import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { toasts } from '@/core/toast';
import WindowHost from '@/core/WindowHost.vue';
import { winStack } from '@/core/windows';
import { addMessages } from '@/i18n';
import de from '../de.json';
import Sources from './Sources.vue';

type Sent = { method: string; path: string; body: Record<string, unknown> };
let sent: Sent[] = [];
let refused = '';
const source = (name: string, path: string) => ({ name, path, readOnly: false, indexed: false, skipHidden: true, exclude: [] });
const SOURCES = [source('Daten', '/mnt/user/daten'), source('Fotos', '/mnt/user/fotos')];

async function server(url: string, init: RequestInit = {}) {
  const path = new URL(url, 'http://cc.test').pathname.replace('/api/v1', ''), method = init.method ?? 'GET';
  const body = init.body ? JSON.parse(String(init.body)) : {};
  if (method !== 'GET') sent.push({ method, path, body });
  if (method === 'PUT' && refused) return new Response(JSON.stringify({ title: 'Bad Request', status: 400, detail: refused }), { status: 400, headers: { 'Content-Type': 'application/problem+json' } });
  if (path === '/fs/list') return new Response('{}', { status: 404, headers: { 'Content-Type': 'application/problem+json' } });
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
  refused = '';
  vi.stubGlobal('fetch', vi.fn(server));
});
let app: ReturnType<typeof createApp> | undefined;
afterEach(() => {
  app?.unmount();
  winStack.splice(0);
  toasts.splice(0);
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

const open = async () => {
  app = createApp({ render: () => [h(Sources), h(WindowHost)] });
  app.mount(document.body.appendChild(document.createElement('div')));
  await settle();
};

describe('saving a source', () => {
  it('says why the server refused it and keeps the window', async () => {
    refused = "/mnt/user/daten holds CannonCommander's own data, so it cannot be a source";
    await open();
    await click(q('[data-open="0"]'));
    await click(verb());
    expect(sent.map((s) => s.path)).toEqual(['/admin/sources']);
    expect(toasts.map((x) => x.text)).toEqual([refused]);
    expect(q('#a-sname')).not.toBeNull();
  });
});

describe('adding a source', () => {
  it('takes a folder outside the sources there are', async () => {
    await open();
    await click([...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === de.sources.add));
    const fill = (sel: string, text: string) => {
      const input = q(sel) as HTMLInputElement;
      input.value = text;
      input.dispatchEvent(new Event('input'));
    };
    fill('#a-sname', 'Backup');
    fill('#a-spath', '/backup');
    await settle();
    await click(verb());
    expect(sent).toMatchObject([{ method: 'PUT', path: '/admin/sources', body: { sources: [...SOURCES, { name: 'Backup', path: '/backup' }] } }]);
  });
});

describe('removing a source', () => {
  it('asks in a house window what goes and what stays, and removes only on the second click', async () => {
    await open();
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

  it('says why the server refused it', async () => {
    refused = '/mnt/user/fotos does not exist';
    await open();
    await click(document.querySelector('.glim-list-row-more'));
    await click([...document.querySelectorAll('.glim-menu [role="menuitem"]')].find((m) => m.textContent?.includes('Entfernen')));
    await click(verb());
    await click(verb());
    expect(toasts.map((x) => x.text)).toEqual([refused]);
  });
});
