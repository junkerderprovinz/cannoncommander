import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import type { AppSettings, FoundOffice } from '@/api/admin';
import shareEn from '@/features/share/en.json';
import { addMessages, setLanguage } from '@/i18n';
import WindowHost from '@/core/WindowHost.vue';
import { winStack } from '@/core/windows';
import { useUser } from '@/stores/user';
import en from '../en.json';
import Integrations from './Integrations.vue';

type Sent = { method: string; path: string; body: Record<string, unknown> };
let sent: Sent[] = [];
let settings: AppSettings;
let found: { docker: boolean; servers: FoundOffice[] };

const answer = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

async function server(url: string, init: RequestInit = {}) {
  const path = new URL(url, 'http://cc.test').pathname.replace('/api/v1', ''), method = init.method ?? 'GET';
  const body = init.body ? JSON.parse(String(init.body)) : {};
  if (method !== 'GET') sent.push({ method, path, body });
  if (path === '/admin/app' && method === 'GET') return answer(200, settings);
  if (path === '/admin/app') {
    settings.office = { ...settings.office, ...(body.office ?? {}) };
    const { token, ...al } = body.arrowloop ?? {};
    settings.arrowloop = { ...settings.arrowloop, ...al, ...(token === undefined ? {} : { tokenSet: token !== '' }) };
    return answer(200, settings);
  }
  if (path === '/admin/office/found') return answer(200, found);
  if (path === '/admin/office/connect') {
    const s = found.servers.find((f) => f.id === body.id)!;
    settings.office = { kind: s.kind, url: s.url, secretSet: s.secret === 'found' };
    return answer(200, { result: { kind: s.kind, ok: true, reachable: true, token: 'ok' }, office: settings.office });
  }
  if (path === '/share-targets') return answer(200, { targets: [{ id: 'own', kind: 'own', name: 'CannonCommander', address: '', account: '', default: true, caps: {} }] });
  if (path === '/remotes') return answer(200, { remotes: [], rclone: { installed: true, running: true } });
  if (path === '/admin/integrations/test') return answer(200, { kind: body.kind, ok: false, reachable: true, token: 'missing' });
  return answer(404, { title: 'not found' });
}

beforeAll(() => {
  addMessages('config', { en });
  addMessages('share', { en: shareEn });
  setLanguage('en');
});
beforeEach(() => {
  sent = [];
  settings = {
    office: { kind: 'none', url: '', secretSet: false },
    arrowloop: { url: '', tokenSet: false },
    previews: { thumbs: true, video: false }, webdav: true, terminal: false,
  } as unknown as AppSettings;
  found = {
    docker: true,
    servers: [
      { id: 'e1', kind: 'eurooffice', name: 'euro-office', url: 'http://tower.lan:9900', reachable: true, secret: 'found' },
      { id: 'c1', kind: 'collabora', name: 'collabora', url: 'https://tower.lan:9980', reachable: false, wopi: 'blocked', allow: 'http://tower.lan:8480' },
    ],
  };
  vi.stubGlobal('fetch', vi.fn(server));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
});

let app: ReturnType<typeof createApp> | undefined;
afterEach(() => {
  app?.unmount();
  winStack.splice(0);
  document.body.innerHTML = '';
});

const settle = async () => {
  for (let i = 0; i < 8; i++) {
    await new Promise((r) => setTimeout(r, 0));
    await nextTick();
  }
};
async function open(role = 'admin') {
  const pinia = createPinia();
  setActivePinia(pinia);
  useUser().me = { name: 'anna', full: 'Anna', role };
  app = createApp({ render: () => [h(Integrations), h(WindowHost)] }).use(pinia);
  app.mount(document.body.appendChild(document.createElement('div')));
  await settle();
}
const conn = () => document.querySelector<HTMLElement>('[data-office] [data-glim="ConnectionRow"]');
const button = (id: string) => conn()?.querySelector<HTMLButtonElement>(`[data-connection="${id}"]`);
const tile = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button.glim-readme-btn')].find((b) => b.querySelector('.glim-readme-btn-name')?.textContent === name)!;
const footButton = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.glim-modal-foot button')].find((b) => b.textContent?.trim() === label)!;
const click = async (el: Element) => {
  (el as HTMLElement).click();
  await settle();
};

describe('the office card', () => {
  it('is an empty card with the pick button under it while no server is connected', async () => {
    await open();
    expect(document.querySelector('[data-office] .glim-empty')?.textContent).toContain('No office server connected');
    expect(document.querySelector('[data-office] .glim-empty-foot [data-office-pick]')?.textContent).toContain('Pick an office server');
    expect(document.querySelector('[data-probe]')).toBeNull();
    expect(conn()).toBeNull();
  });

  it('shows the connected server as a row to test, edit and remove', async () => {
    settings.office = { kind: 'collabora', url: 'https://office.tower.lan', secretSet: false };
    await open();
    expect(conn()?.getAttribute('aria-label')).toBe('Collabora Online');
    expect(conn()?.querySelector('.glim-connection-status')?.textContent).toBe('https://office.tower.lan');
    expect(conn()?.querySelector('.glim-connection-tile svg')).not.toBeNull();
    for (const id of ['test', 'edit', 'remove']) expect(button(id)).not.toBeNull();
    expect(document.querySelector('[data-office] .glim-empty')).toBeNull();
  });

  it('connects a server Docker runs here with one click on its tile', async () => {
    await open();
    await click(document.querySelector('[data-office-pick]')!);
    await click(tile('Euro-Office'));
    expect(sent.at(-1)).toMatchObject({ path: '/admin/office/connect', body: { id: 'e1' } });
    expect(conn()?.getAttribute('aria-label')).toBe('Euro-Office');
    expect(conn()?.querySelector('.glim-connection-status')?.textContent).toBe('http://tower.lan:9900');
  });

  it('saves the address typed for a suite nothing runs for here, then tests it', async () => {
    await open();
    await click(document.querySelector('[data-office-pick]')!);
    await click(tile('OnlyOffice'));
    const url = document.querySelector<HTMLInputElement>('#a-oourl input, input#a-oourl')!;
    url.value = 'http://nas.lan:9900';
    url.dispatchEvent(new Event('input'));
    await settle();
    await click(footButton('Connect'));
    expect(sent.find((x) => x.path === '/admin/app')).toMatchObject({ body: { office: { kind: 'onlyoffice', url: 'http://nas.lan:9900' } } });
    expect(sent.at(-1)).toMatchObject({ path: '/admin/integrations/test', body: { kind: 'onlyoffice', url: 'http://nas.lan:9900' } });
    expect(document.querySelector('.glim-provider-pick')).toBeNull();
    expect(conn()?.getAttribute('aria-label')).toBe('OnlyOffice');
  });

  it('removes the server only on the second click in its window', async () => {
    settings.office = { kind: 'collabora', url: 'https://office.tower.lan', secretSet: false };
    await open();
    await click(button('remove')!);
    expect(sent.some((x) => x.body?.office)).toBe(false);
    const verb = winStack.at(-1)!.foot.find((f) => f.primary)!;
    expect(verb.sure).toBeTruthy();
    await verb.run?.(document.body);
    await settle();
    expect(sent.at(-1)).toMatchObject({ body: { office: { kind: 'none' } } });
    expect(conn()).toBeNull();
    expect(document.querySelector('[data-office] .glim-empty')).not.toBeNull();
  });
});

describe('the ArrowLoop card', () => {
  const row = () => document.querySelector<HTMLElement>('[data-arrowloop] [data-glim="ConnectionRow"]');
  const action = (id: string) => row()?.querySelector<HTMLButtonElement>(`[data-connection="${id}"]`);
  const type = async (sel: string, text: string) => {
    const input = document.querySelector<HTMLInputElement>(`${sel} input, input${sel}`)!;
    input.value = text;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  const primary = () => [...document.querySelectorAll<HTMLButtonElement>('[data-f]')].at(-1)!;

  it('is an empty card with the connect button under it while no address is set', async () => {
    await open();
    expect(document.querySelector('[data-arrowloop] .glim-empty')?.textContent).toContain('No ArrowLoop connected');
    expect(document.querySelector('[data-arrowloop] .glim-empty-foot [data-arrowloop-add]')?.textContent).toContain('Connect ArrowLoop');
    expect(document.querySelector('[data-arrowloop] #a-alurl, [data-arrowloop] #a-altoken')).toBeNull();
    expect(row()).toBeNull();
  });

  it('shows the connected ArrowLoop as a row to test, edit and remove, with the paths under it', async () => {
    settings.arrowloop = { url: 'http://tower.lan:8095', tokenSet: true, paths: { '/mnt/user': '/data' } };
    await open();
    expect(row()?.getAttribute('aria-label')).toBe('ArrowLoop');
    expect(row()?.querySelector('.glim-connection-status')?.textContent).toBe('http://tower.lan:8095');
    expect(row()?.querySelector('.glim-connection-tile svg')).not.toBeNull();
    for (const id of ['test', 'edit', 'remove']) expect(action(id)).not.toBeNull();
    expect(document.querySelector<HTMLInputElement>('[data-arrowloop] input[placeholder="/data"]')?.value).toBe('/data');
    expect(document.querySelector('[data-arrowloop] .glim-empty')).toBeNull();
  });

  it('connects from a window with the address and the token, then tests the connection', async () => {
    await open();
    await click(document.querySelector('[data-arrowloop-add]')!);
    expect(document.querySelector('.win .glim-subcard')).toBeNull();
    expect(document.querySelector('.win .house-solo.house-brand svg')).not.toBeNull();
    await type('#a-alurl', 'http://tower.lan:8095');
    await type('#a-altoken', 'al_secret');
    await click(primary());
    expect(sent.find((x) => x.path === '/admin/app')).toMatchObject({ body: { arrowloop: { url: 'http://tower.lan:8095', token: 'al_secret' } } });
    expect(sent.at(-1)).toMatchObject({ path: '/admin/integrations/test', body: { kind: 'arrowloop', url: 'http://tower.lan:8095', token: 'al_secret' } });
    expect(document.querySelector('#a-alurl')).toBeNull();
    expect(row()?.querySelector('.glim-connection-status')?.textContent).toBe('http://tower.lan:8095');
  });

  it('keeps the window open on an address without its scheme', async () => {
    await open();
    await click(document.querySelector('[data-arrowloop-add]')!);
    await type('#a-alurl', 'tower.lan:8095');
    await click(primary());
    expect(sent.some((x) => x.path === '/admin/app')).toBe(false);
    expect(document.querySelector('#a-alurl')).not.toBeNull();
  });

  it('removes the connection only on the second click in its window', async () => {
    settings.arrowloop = { url: 'http://tower.lan:8095', tokenSet: true };
    await open();
    await click(action('remove')!);
    expect(sent.some((x) => x.body?.arrowloop)).toBe(false);
    const verb = winStack.at(-1)!.foot.find((f) => f.primary)!;
    expect(verb.sure).toBeTruthy();
    await verb.run?.(document.body);
    await settle();
    expect(sent.at(-1)).toMatchObject({ body: { arrowloop: { url: '', token: '' } } });
    expect(row()).toBeNull();
    expect(document.querySelector('[data-arrowloop] .glim-empty')).not.toBeNull();
  });
});

describe('the integrations tab', () => {
  it('connects the places links go through, and leaves pictures, WebDAV and the terminal to their own tabs', async () => {
    await open();
    expect(document.querySelector('[data-target="own"]')).not.toBeNull();
    expect(document.querySelector('[data-add]')).not.toBeNull();
    for (const it of ['thumbs', 'videoPreview', 'webdav', 'terminal']) expect(document.querySelector(`[data-it="${it}"]`)).toBeNull();
  });

  it('leaves the places links go through to the admins', async () => {
    await open('user');
    expect(document.querySelector('[data-target]')).toBeNull();
  });
});
