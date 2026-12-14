import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import WindowHost from '@/core/WindowHost.vue';
import { winStack } from '@/core/windows';
import { addMessages } from '@/i18n';
import de from '../de.json';
import Sources from './Sources.vue';

type Sent = { method: string; path: string; body: Record<string, unknown> };
let sent: Sent[] = [];
const source = (name: string, path: string) => ({ name, path, readOnly: false, indexed: false, skipHidden: true, exclude: [] });
const SOURCES = [source('Daten', '/mnt/user/daten'), source('Fotos', '/mnt/user/fotos')];

async function server(url: string, init: RequestInit = {}) {
  const path = new URL(url, 'http://cc.test').pathname.replace('/api/v1', ''), method = init.method ?? 'GET';
  const body = init.body ? JSON.parse(String(init.body)) : {};
  if (method !== 'GET') sent.push({ method, path, body });
  const out = path === '/admin/sources' ? { sources: SOURCES, devices: [], restartNeeded: false } : path === '/admin/index' ? { sources: [] } : {};
  return new Response(JSON.stringify(out), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

beforeAll(() => {
  addMessages('config', { de });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
});
beforeEach(() => {
  setActivePinia(createPinia());
  sent = [];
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
const q = (sel: string) => document.querySelector<HTMLElement>(sel);
const click = async (el: Element | null | undefined) => {
  (el as HTMLElement).click();
  await settle();
};
const verb = () => [...document.querySelectorAll<HTMLButtonElement>('[data-f]')].at(-1)!;

describe('removing a source', () => {
  it('asks in a house window what goes and what stays, and removes only on the second click', async () => {
    app = createApp({ render: () => [h(Sources), h(WindowHost)] });
    app.mount(document.body.appendChild(document.createElement('div')));
    await settle();
    await click(document.querySelector('.glim-list-row-more'));
    await click([...document.querySelectorAll('.glim-menu [role="menuitem"]')].find((m) => m.textContent?.includes('Entfernen')));
    expect(q('.win-house--scene [data-part="minus"]')).not.toBeNull();
    expect(q('.house-head')!.textContent).toBe('Daten entfernen?');
    expect(q('.house-sub')!.textContent).toBe('Ihr Index geht mit, die Dateien in /mnt/user/daten bleiben auf dem Server.');
    await click(verb());
    expect(verb().textContent?.trim()).toBe('Wirklich entfernen?');
    expect(sent).toEqual([]);
    await click(verb());
    expect(sent).toEqual([{ method: 'PUT', path: '/admin/sources', body: { sources: [SOURCES[1]] } }]);
  });
});
