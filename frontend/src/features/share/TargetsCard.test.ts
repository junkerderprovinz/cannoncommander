import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import type { ShareTarget } from '@/api/admin';
import { winStack } from '@/core/windows';
import shareDe from './de.json';
import { addMessages, setLanguage } from '@/i18n';
import { useUser } from '@/stores/user';
import de from '@/features/config/de.json';
import { loadMarks } from '@/features/config/remotes';
import TargetsCard from './TargetsCard.vue';

const ALL = { expiry: true, limit: true, password: true };
let targets: ShareTarget[] = [];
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
async function open() {
  useUser().me = { name: 'anna', full: 'Anna', role: 'admin' };
  app = createApp(TargetsCard);
  app.mount(document.body.appendChild(document.createElement('div')));
  await settle();
}
const row = (id: string) => document.querySelector<HTMLElement>(`[data-target="${id}"]`)!;
const button = (el: HTMLElement, label: string) => [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.getAttribute('aria-label') === label || b.textContent?.trim() === label);

describe('the places links go through', () => {
  it('shows every connected place as a connection row with its mark, the default marked', async () => {
    await open();
    expect([...document.querySelectorAll('[data-target]')].map((r) => r.getAttribute('data-target'))).toEqual(['own', 'c1', 'n1']);
    expect(row('c1').classList).toContain('glim-connection');
    expect(row('c1').textContent).toContain('CastleParcel');
    expect(row('c1').textContent).toContain('parcel.example.org');
    expect(row('c1').textContent).toContain('Standard');
    expect(row('n1').querySelector('svg')).not.toBeNull();
    expect(button(row('c1'), 'Als Standard')).toBeUndefined();
    expect(button(row('own'), 'Als Standard')).toBeDefined();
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

  it('lets the own link go like any other place', async () => {
    await open();
    await (button(row('own'), 'Trennen')!.click(), settle());
    await winStack.at(-1)!.foot.find((f) => f.primary)!.run?.(document.body);
    await settle();
    expect(sent.at(-1)).toMatchObject({ method: 'DELETE', path: '/share-targets/own' });
    expect(document.querySelector('[data-target="own"]')).toBeNull();
  });

  it('shows an empty card with the connect button under it once nothing is left', async () => {
    targets = [];
    await open();
    expect(document.querySelector('.glim-empty')?.textContent).toContain('Noch kein Anbieter angebunden');
    expect(document.querySelector('.glim-empty-foot [data-add]')?.textContent).toContain('Anbieter anbinden');
  });
});
