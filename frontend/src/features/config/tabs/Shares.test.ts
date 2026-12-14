import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import type { ShareTarget } from '@/api/admin';
import { winStack } from '@/core/windows';
import shareDe from '@/features/share/de.json';
import { addMessages, setLanguage } from '@/i18n';
import { useUser } from '@/stores/user';
import de from '../de.json';
import { loadMarks } from '../remotes';
import Shares from './Shares.vue';

const ALL = { expiry: true, limit: true, password: true };
let targets: ShareTarget[] = [];
let links: unknown[] = [];
let sent: { method: string; path: string; body: Record<string, unknown> }[] = [];

const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
async function server(url: string, init: RequestInit = {}) {
  const path = new URL(url, 'http://cc.test').pathname.replace('/api/v1', ''), method = init.method ?? 'GET';
  const body = init.body ? JSON.parse(String(init.body)) : {};
  if (method !== 'GET') sent.push({ method, path, body });
  if (path === '/share-targets' && method === 'GET') return json(200, { targets });
  if (path === '/share-targets/default') {
    targets = targets.map((x) => ({ ...x, default: x.id === body.id }));
    return json(200, { targets });
  }
  if (path.startsWith('/share-targets/') && method === 'DELETE') {
    targets = targets.filter((x) => `/share-targets/${x.id}` !== path);
    return json(204);
  }
  if (path === '/remotes') return json(200, { remotes: [], rclone: { installed: true, running: true } });
  if (path === '/admin/shares') return json(200, links);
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
  targets = [
    { id: 'own', kind: 'own', name: 'CannonCommander', address: '', account: '', default: false, caps: ALL },
    { id: 'c1', kind: 'castleparcel', name: 'parcel.example.org', address: 'https://parcel.example.org', account: '', default: true, caps: ALL },
    { id: 'n1', kind: 'nextcloud', name: 'cloud.example.org', address: 'https://cloud.example.org', account: 'anna', default: false, caps: { ...ALL, limit: false } },
  ];
  links = [];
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
const row = (id: string) => document.querySelector<HTMLElement>(`[data-target="${id}"]`)!;
const button = (el: HTMLElement, label: string) => [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.getAttribute('aria-label') === label || b.textContent?.trim() === label);

describe('sharing through other providers in the settings', () => {
  it('lists every connected place with its mark, the default marked', async () => {
    await open();
    expect([...document.querySelectorAll('[data-target]')].map((r) => r.getAttribute('data-target'))).toEqual(['own', 'c1', 'n1']);
    expect(row('c1').textContent).toContain('CastleParcel');
    expect(row('c1').textContent).toContain('parcel.example.org');
    expect(row('c1').textContent).toContain('Standard');
    expect(row('n1').querySelector('svg')).not.toBeNull();
    expect(button(row('c1'), 'Als Standard')).toBeUndefined();
    expect(button(row('own'), 'Trennen')).toBeUndefined();
  });

  it('makes another place the default', async () => {
    await open();
    await (button(row('n1'), 'Als Standard')!.click(), settle());
    expect(sent.at(-1)).toEqual({ method: 'PUT', path: '/share-targets/default', body: { id: 'n1' } });
    expect(row('n1').textContent).toContain('Standard');
  });

  it('disconnects a place only on the second click in its window, and says its links stay', async () => {
    await open();
    await (button(row('n1'), 'Trennen')!.click(), settle());
    const w = winStack.at(-1)!;
    expect(w.props?.sub).toContain('bleiben dort bestehen');
    const verb = w.foot.find((f) => f.primary)!;
    expect(verb.sure).toBe('Wirklich trennen?');
    await verb.run?.(document.body);
    await settle();
    expect(sent.at(-1)).toMatchObject({ method: 'DELETE', path: '/share-targets/n1' });
    expect(document.querySelector('[data-target="n1"]')).toBeNull();
  });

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

  it('leaves the places to the admins', async () => {
    await open('user');
    expect(document.querySelector('[data-target]')).toBeNull();
  });
});
