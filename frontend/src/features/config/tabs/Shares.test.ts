import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import { winStack } from '@/core/windows';
import shareDe from '@/features/share/de.json';
import { addMessages, setLanguage } from '@/i18n';
import { useUser } from '@/stores/user';
import de from '../de.json';
import { loadMarks } from '../remotes';
import Shares from './Shares.vue';

let links: unknown[] = [];
let webdav = false;
let sent: { method: string; path: string; body: Record<string, unknown> }[] = [];

const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
async function server(url: string, init: RequestInit = {}) {
  const path = new URL(url, 'http://cc.test').pathname.replace('/api/v1', ''), method = init.method ?? 'GET';
  const body = init.body ? JSON.parse(String(init.body)) : {};
  if (method !== 'GET') sent.push({ method, path, body });
  if (path === '/remotes') return json(200, { remotes: [], rclone: { installed: true, running: true } });
  if (path === '/admin/shares') return json(200, links);
  if (path === '/admin/app' && method === 'GET') return json(200, { webdav });
  if (path === '/admin/app') {
    webdav = body.webdav;
    return json(200, { webdav });
  }
  return json(200, []);
}

beforeAll(async () => {
  addMessages('config', { de });
  addMessages('share', { de: shareDe });
  await setLanguage('de');
  await loadMarks();
});
beforeEach(() => {
  sent = [];
  links = [];
  webdav = false;
  setActivePinia(createPinia());
  vi.stubGlobal('fetch', vi.fn(server));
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
  useUser().me = { name: 'anna', full: 'Anna', role };
  app = createApp(Shares);
  app.mount(document.body.appendChild(document.createElement('div')));
  await settle();
}

describe('links in the settings', () => {
  it('tells a link on another server by its place, and while its files go there', async () => {
    links = [{
      id: 's1', slug: 's1', kind: 'folder', name: 'Urlaub 2026', message: '', paths: ['/mnt/user/Urlaub 2026'], owner: 'anna', created: '2026-12-14T12:00:00Z',
      expires: null, password: false, limit: 0, downloads: 0, views: 0, uploads: false, uploadLimit: 0, uploaded: 0, notify: false, state: 'pending',
      target: { id: 'c1', kind: 'castleparcel', name: 'parcel.example.org' }, job: 'j1',
    }];
    await open();
    const link = document.querySelector<HTMLElement>('[data-open="0"]')!;
    expect(link.textContent).toContain('CastleParcel');
    expect(link.textContent).toContain('Wird hochgeladen');
    expect(link.textContent).not.toContain('Aufrufe');
    link.click();
    await settle();
    expect(winStack).toHaveLength(0);
  });
});

describe('WebDAV', () => {
  it('is switched on beside the links, and shows its address while it runs', async () => {
    await open();
    expect(document.body.textContent).not.toContain('/dav/');
    const toggle = document.querySelector<HTMLElement>('[data-it="webdav"]')!;
    (toggle.matches('[role="switch"]') ? toggle : toggle.querySelector<HTMLElement>('[role="switch"]')!).click();
    await settle();
    expect(sent.at(-1)).toEqual({ method: 'PUT', path: '/admin/app', body: { webdav: true } });
    expect(document.querySelector<HTMLInputElement>('[data-dav] input')?.value).toMatch(/\/dav\/$/);
  });

  it('is left to the admins', async () => {
    await open('user');
    expect(document.querySelector('[data-it="webdav"]')).toBeNull();
  });
});
