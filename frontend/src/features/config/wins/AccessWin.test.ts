import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import type { User } from '@/api/admin';
import WindowHost from '@/core/WindowHost.vue';
import { winStack } from '@/core/windows';
import { addMessages } from '@/i18n';
import de from '../de.json';
import AccessWin from './AccessWin.vue';

type Sent = { method: string; path: string; body: Record<string, unknown> };
let sent: Sent[] = [];
const ANNA = { name: 'anna', full: 'Anna' } as User;
const LISTS: Record<string, unknown[]> = {
  sessions: [{ id: 's1', created: '2026-12-01T08:00:00Z', seen: '2026-12-14T08:00:00Z', userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Firefox/140.0', ip: '10.0.0.5', current: false }],
  tokens: [{ id: 't1', name: 'Backup', created: '2026-12-01T08:00:00Z', last: null, rights: 'r', expires: null }],
  passkeys: [{ id: 'p1', name: 'Handy', origin: 'https://cc.test', created: '2026-12-01T08:00:00Z', last: null }],
};

async function server(url: string, init: RequestInit = {}) {
  const path = new URL(url, 'http://cc.test').pathname.replace('/api/v1', ''), method = init.method ?? 'GET';
  const body = init.body ? JSON.parse(String(init.body)) : {};
  if (method !== 'GET') sent.push({ method, path, body });
  const list = /^\/admin\/users\/anna\/(\w+)$/.exec(path)?.[1];
  const out = method === 'GET' && list ? { items: LISTS[list] ?? [] } : {};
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
const verb = () => [...document.querySelectorAll<HTMLButtonElement>('.win-house [data-f]')].at(-1)!;
async function open() {
  app = createApp({ render: () => [h(AccessWin, { user: ANNA, changed: () => {} }), h(WindowHost)] });
  app.mount(document.body.appendChild(document.createElement('div')));
  await settle();
}
const rowButton = (k: number) => document.querySelectorAll<HTMLElement>('.glim-list-row .glim-list-row-action, .glim-list-row button')[k];
const asked = () => ({ part: !!q('.win-house--scene .house-stage svg'), head: q('.house-head')?.textContent, sub: q('.house-sub')?.textContent });

describe('taking away the ways into an account', () => {
  async function answer(sure: string, request: Sent) {
    await click(verb());
    expect(verb().textContent?.trim()).toBe(sure);
    expect(sent).toEqual([]);
    await click(verb());
    expect(sent).toEqual([request]);
  }

  it('asks in a house window before a session is signed out', async () => {
    await open();
    await click(rowButton(0));
    expect(q('.win-house--scene [data-part="padlock"]')).not.toBeNull();
    expect(asked()).toEqual({ part: true, head: 'Anna auf Firefox auf Windows abmelden?', sub: 'Anna muss sich auf dem Gerät neu anmelden.' });
    await answer('Wirklich abmelden?', { method: 'DELETE', path: '/admin/users/anna/sessions/s1', body: {} });
  });

  it('asks in a house window before a token is revoked', async () => {
    await open();
    await click(rowButton(1));
    expect(q('.win-house--scene [data-part="void"]')).not.toBeNull();
    expect(asked()).toEqual({ part: true, head: 'Token Backup widerrufen?', sub: 'Was ihn benutzt, bekommt danach keinen Zugriff mehr.' });
    await answer('Wirklich widerrufen?', { method: 'DELETE', path: '/admin/users/anna/tokens/t1', body: {} });
  });

  it('asks in a house window before a passkey is removed', async () => {
    await open();
    await click(rowButton(2));
    expect(q('.win-house--scene [data-part="person"]')).not.toBeNull();
    expect(asked()).toEqual({ part: true, head: 'Passkey Handy entfernen?', sub: 'Anna kann sich danach nicht mehr damit anmelden.' });
    await answer('Wirklich entfernen?', { method: 'DELETE', path: '/admin/users/anna/passkeys/p1', body: {} });
  });

  it('asks in a house window before every way in ends, and says the password stays', async () => {
    await open();
    await click(q('[data-acc-all]'));
    expect(q('.win-house--scene [data-part="end"]')).not.toBeNull();
    expect(asked()).toEqual({ part: true, head: 'Alle Zugänge von Anna beenden?', sub: 'Alle Sitzungen, API-Tokens und Passkeys gelten danach nicht mehr, nur das Passwort bleibt.' });
    await answer('Wirklich beenden?', { method: 'PATCH', path: '/admin/users/anna', body: { revoke: true } });
  });

  it('names the sign out on its row', async () => {
    await open();
    expect(rowButton(0)!.getAttribute('aria-label') ?? rowButton(0)!.textContent).toContain('Abmelden');
  });
});
