import { createPinia, setActivePinia } from 'pinia';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { restoreNotices } from '@glimstone/core';
import { createApp, h, nextTick } from 'vue';
import WindowHost from '@/core/WindowHost.vue';
import { toasts } from '@/core/toast';
import { winStack } from '@/core/windows';
import { addMessages } from '@/i18n';
import { reauthClient } from '@/signin/kit';
import { askForPassword } from '@/signin/reauth';
import { useUser } from '@/stores/user';
import { withoutLayers } from '@/testing/layers';
import de from '../de.json';
import McpCard from './McpCard.vue';

type Sent = { method: string; path: string; body: Record<string, unknown> };
let sent: Sent[] = [];
let list: Record<string, unknown>;
// The session's sign-in is old until the password is confirmed, and askPassword says whether the account has one.
let fresh = false;
let askPassword = true;

const key = (id: string, label: string, more: Record<string, unknown> = {}) => ({
  id: id.padEnd(32, '0'), owner: 'jdp', own: true, viaOAuth: false, label, client: 'claude-code', hint: 'q7Xe', canWrite: false, createdAt: 1_700_000_000,
  rotatedAt: 0, lastUsedAt: 0, lastUsedFrom: '', revokedAt: 0, revokedReason: '', unusable: '', callsToday: 3, ...more,
});
function answer(status: number, body?: unknown) {
  const problem = status >= 400;
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': problem ? 'application/problem+json' : 'application/json' } });
}
async function server(url: string, init: RequestInit = {}) {
  const u = new URL(url, 'http://cc.test');
  const path = u.pathname.replace('/api/v1', ''), method = init.method ?? 'GET';
  const body = init.body ? JSON.parse(String(init.body)) : {};
  if (method !== 'GET') sent.push({ method, path, body });
  if (path === '/api/signin/v1/me/confirm') {
    fresh = body.password === 'geheim';
    return fresh ? answer(200, {}) : answer(401, { error: 'wrongPassword' });
  }
  const stale = () => answer(403, { status: 403, code: 'signInAgain', params: { askPassword }, detail: 'sign in again' });
  if (path === '/mcp/keys' && method === 'GET') {
    const all = u.searchParams.get('all') === 'true';
    const others = all ? [key('b', 'LM Studio', { owner: 'anna', own: false, client: 'lmstudio' })] : [];
    return answer(200, { ...list, keys: [...(list.keys as unknown[]), ...others] });
  }
  if (path === '/mcp/keys' && method === 'POST') {
    if (list.signIn && !fresh) return stale();
    return answer(201, { key: 'ccmcp_fresh', item: key('c', String(body.label), { canWrite: body.canWrite }) });
  }
  if (/^\/mcp\/keys\/\w+\/rotate$/.test(path)) return answer(200, { key: 'ccmcp_rotated', item: key('a', 'Claude Code') });
  if (/^\/mcp\/keys\/\w+$/.test(path) && method === 'PATCH') {
    if (body.canWrite && list.signIn && !fresh) return stale();
    return answer(200, key('a', 'Claude Code', { canWrite: body.canWrite }));
  }
  return answer(204);
}

const settings = (more: Record<string, unknown> = {}) => ({
  endpointPath: 'mcp', limit: 10, signIn: true, desktop: false,
  writeLimits: { entriesPerCall: 25, entriesPerHour: 200, filesPerCall: 10000, bytesPerCall: 53687091200, callsPerMinute: 120 },
  keys: [key('a', 'Claude Code')], revoked: [], oauth: { possible: true, enabled: false, issuer: '', active: false, grantLimit: 10 }, ...more,
});

beforeAll(() => {
  addMessages('config', { de });
});
beforeEach(() => {
  setActivePinia(createPinia());
  sent = [];
  list = settings();
  fresh = false;
  askPassword = true;
  vi.stubGlobal('fetch', vi.fn(server));
});
let stopAsking = () => {};
let app: ReturnType<typeof createApp> | undefined;
afterEach(() => {
  reauthClient.reauth.cancel();
  stopAsking();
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
async function mount(role = 'user') {
  useUser().me = { name: 'jdp', full: 'jdp', role };
  stopAsking = askForPassword(reauthClient.reauth, () => 'jdp');
  app = createApp({ render: () => [h(McpCard), h(WindowHost)] });
  app.mount(document.body.appendChild(document.createElement('div')));
  await settle();
}
const q = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);
// The password question is the house window with the password field.
const passwordWin = () => document.querySelector('#reauth-password')?.closest<HTMLElement>('.win') ?? null;
const click = async (el: Element | null) => {
  (el as HTMLElement).click();
  await settle();
};
// The window's own buttons sit in its foot, the primary one last.
const primary = () => [...document.querySelectorAll<HTMLButtonElement>('[data-f]')].at(-1)!;
const type = async (sel: string, text: string) => {
  const input = q<HTMLInputElement>(sel)!;
  input.value = text;
  input.dispatchEvent(new Event('input'));
  await settle();
};
async function confirmPassword(password: string) {
  await type('#reauth-password', password);
  await click(passwordWin()!.querySelector('.glim-btn--accent'));
}
const cardTitles = () => [...document.querySelectorAll('.glim-notch-card > .glim-panel-heading h2')].map((x) => x.textContent?.trim());

describe('the MCP server card', () => {
  it('is an empty card with the client choice under it while the account has no key', async () => {
    list = settings({ keys: [] });
    await mount();
    expect(q('[data-mcp="card"] .glim-empty')?.textContent).toContain('Noch kein Client angebunden');
    expect(q('[data-mcp="card"] .glim-empty-foot #mcp-choose')?.textContent).toContain('Client wählen');
    for (const it of ['status', 'endpoint', 'keys']) expect(q(`[data-mcp="${it}"]`)).toBeNull();
    expect(q('[data-mcp="card"] .glim-subcard')).toBeNull();
  });

  it('shows the account its own keys and the endpoint, and no other account\'s', async () => {
    await mount();
    expect(cardTitles()).toEqual(['MCP-Server']);
    expect(q('[data-mcp="keys"]')?.textContent).toContain('Claude Code');
    expect(q('[data-mcp="keys"]')?.textContent).toContain('…q7Xe');
    expect(document.body.innerHTML).toContain('http://localhost:3000/mcp');
  });

  it('makes a new key that only reads unless the switch is turned on, after the password when the sign-in is old', async () => {
    await mount();
    await click(q('#mcp-choose'));
    await click(q('[data-client="cursor"] button'));
    const toggle = q('[data-mcp="newWrite"]');
    expect(toggle?.getAttribute('aria-checked')).toBe('false');
    await click(q('#mcp-make'));
    await confirmPassword('geheim');
    const made = { method: 'POST', path: '/mcp/keys', body: { label: 'Cursor', client: 'cursor', canWrite: false } };
    expect(sent).toEqual([made, { method: 'POST', path: '/api/signin/v1/me/confirm', body: { password: 'geheim' } }, made]);
    expect(document.body.innerHTML).toContain('ccmcp_fresh');
  });

  it('keeps the window quiet when the password question is cancelled', async () => {
    await mount();
    await click(q('#mcp-choose'));
    await click(q('[data-client="cursor"] button'));
    toasts.splice(0);
    await click(q('#mcp-make'));
    await click([...passwordWin()!.querySelectorAll('button')].find((b) => b.textContent?.includes('Abbrechen'))!);
    expect(passwordWin()).toBeNull();
    expect(toasts.map((x) => x.text)).toEqual([]);
    expect(q('#mcp-make')).not.toBeNull();
  });

  it('picks a client and reads a key\'s log in tool windows', async () => {
    await mount();
    await click(q('#mcp-choose'));
    expect(winStack.at(-1)!.house).toBe('tool');
    winStack.splice(0);
    await nextTick();
    const log = [...document.querySelectorAll<HTMLElement>('[data-key] button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent)?.includes('Protokoll'));
    await click(log!);
    expect(winStack.at(-1)).toMatchObject({ title: 'Claude Code', house: 'tool' });
  });

  it('lets a key write once the password is confirmed, and keeps asking while it is wrong', async () => {
    await mount();
    await click(q('[data-mcp="write"]'));
    expect(winStack).toHaveLength(1);
    expect(sent).toEqual([]);
    await click(primary());
    await confirmPassword('falsch');
    expect(passwordWin()?.textContent).toContain('Das Passwort stimmt nicht');
    await confirmPassword('geheim');
    const write = { method: 'PATCH', path: '/mcp/keys/a0000000000000000000000000000000', body: { canWrite: true } };
    expect(sent.filter((x) => x.method === 'PATCH')).toEqual([write, write]);
    expect(passwordWin()).toBeNull();
    expect(winStack).toHaveLength(0);
  });

  it('takes writing away at once, without a window', async () => {
    list = settings({ keys: [key('a', 'Claude Code', { canWrite: true })] });
    await mount();
    await click(q('[data-mcp="write"]'));
    expect(winStack).toHaveLength(0);
    expect(sent).toEqual([{ method: 'PATCH', path: '/mcp/keys/a0000000000000000000000000000000', body: { canWrite: false } }]);
  });

  it('asks an account that signs in elsewhere for no password, and keeps the window for a new sign-in', async () => {
    askPassword = false;
    await mount();
    await click(q('[data-mcp="write"]'));
    await click(primary());
    expect(passwordWin()).toBeNull();
    expect(winStack).toHaveLength(1);
  });

  it('shows an admin everybody else\'s keys with their owner, and the sign-in through OAuth', async () => {
    await mount('admin');
    expect(cardTitles()).toEqual(['MCP-Server', 'Schlüssel aller Konten']);
    const others = q('[data-mcp="others"]')!;
    expect(others.textContent).toContain('LM Studio');
    expect(others.textContent).toContain('anna');
    expect(q('[data-mcp="oauth"]')).not.toBeNull();
    // Only the owner allows writing, so the admin's switch for it refuses and opens nothing.
    await click(others.querySelector('[data-mcp="write"]'));
    expect(winStack).toHaveLength(0);
    expect(sent).toEqual([]);
    // Revoking stands behind the row's More button.
    await click(others.querySelector('.glim-list-row-more'));
    await click([...document.querySelectorAll('.glim-menu [role="menuitem"]')].find((m) => m.textContent?.includes('Widerrufen')) ?? null);
    await click(primary());
    await click(primary());
    expect(sent).toEqual([{ method: 'POST', path: '/mcp/keys/b0000000000000000000000000000000/revoke', body: {} }]);
  });

  it('in the desktop app says the port may change and leaves out the cloud', async () => {
    list = settings({ signIn: false, desktop: true, oauth: { possible: false, enabled: false, issuer: '', active: false, grantLimit: 10 } });
    await mount('admin');
    expect(q('[data-mcp="port"]')).not.toBeNull();
    expect(q('[data-mcp="oauth"]')).toBeNull();
    await click(q('#mcp-choose'));
    expect(q('[data-group="cloud"]')).toBeNull();
    expect(q('[data-group="local"]')).not.toBeNull();
    await click(q('[data-client="zed"] button'));
    expect(q('#mcp-make')).not.toBeNull();
  });

  it('lets the port notice be dismissed until Settings brings it back', async () => {
    list = settings({ signIn: false, desktop: true });
    await mount();
    expect(q('[data-mcp="port"]')?.matches('[data-glim="Notice"]')).toBe(true);
    await click(q('[data-mcp="port"] .glim-notice-dismiss'));
    expect(q('[data-mcp="port"]')).toBeNull();
    app!.unmount();
    await mount();
    expect(q('[data-mcp="port"]')).toBeNull();
    restoreNotices();
    await settle();
    expect(q('[data-mcp="port"]')).not.toBeNull();
  });

  it('offers the clients as tiles without a search above them', async () => {
    await mount();
    await click(q('#mcp-choose'));
    expect(q('[data-client]')).not.toBeNull();
    expect(q('#mcp-q')).toBeNull();
  });

  it('leaves showing and hiding a tile\'s marks to GlimStone, which swaps them under the pointer', () => {
    // A rule of the app's own outside a layer would beat GlimStone's and keep both marks on a lit tile.
    const css = readFileSync(join(import.meta.dirname, 'mcp.css'), 'utf8');
    const rules = [...css.matchAll(/([^{}]*\.mcp-mark[^{}]*)\{([^}]*)\}/g)];
    for (const [, selector, body] of rules) expect(/svg/.test(selector) && /display/.test(body), selector.trim()).toBe(false);
  });

  it('shows one mark on every client tile, the single colour one waiting for the pointer', async () => {
    // Vitest leaves the stylesheets out, and which mark shows is up to them.
    const sheet = (path: string) => document.head.appendChild(Object.assign(document.createElement('style'), { textContent: withoutLayers(readFileSync(path, 'utf8')) }));
    const sheets = [sheet(join(import.meta.dirname, '../../../../node_modules/@glimstone/core/tokens.css')), sheet(join(import.meta.dirname, 'mcp.css'))];
    try {
      await mount();
      await click(q('#mcp-choose'));
      const tiles = [...document.querySelectorAll('[data-client]')];
      expect(tiles.length).toBeGreaterThan(20);
      const shown = (el: Element) => getComputedStyle(el).display !== 'none';
      for (const tile of tiles) {
        const marks = [...tile.querySelectorAll('.glim-readme-btn-mark svg:not(svg svg)')].filter(shown);
        expect(marks.length, tile.getAttribute('data-client')!).toBe(1);
      }
    } finally {
      sheets.forEach((s) => s.remove());
    }
  });
});

describe('the questions of the MCP server card', () => {
  const pick = async (row: Element | null, item: string) => {
    await click(row!.querySelector('.glim-list-row-more'));
    await click([...document.querySelectorAll('.glim-menu [role="menuitem"]')].find((m) => m.textContent?.includes(item)) ?? null);
  };
  const asked = () => ({ head: q('.house-head')?.textContent, sub: q('.house-sub')?.textContent });

  it('asks in a house window before a key is revoked, and revokes it on the second click', async () => {
    await mount();
    await pick(q('[data-mcp="keys"]'), 'Widerrufen');
    expect(q('.win-house--scene [data-part="void"]')).not.toBeNull();
    expect(asked()).toEqual({ head: 'Claude Code widerrufen?', sub: 'Der Schlüssel gilt danach nicht mehr, gestartete Aufgaben behalten seinen Namen.' });
    await click(primary());
    expect(primary().textContent?.trim()).toBe('Wirklich widerrufen?');
    expect(sent).toEqual([]);
    await click(primary());
    expect(sent).toEqual([{ method: 'POST', path: '/mcp/keys/a0000000000000000000000000000000/revoke', body: {} }]);
  });

  it('asks in a house window before a revoked key leaves the list, and removes it on the second click', async () => {
    list = settings({ revoked: [key('r', 'Altes Notebook', { revokedAt: 1_700_000_500 })] });
    await mount();
    await click(q('[data-mcp="revoked"]'));
    await pick(q('[data-mcp="revoked"]')!.closest('.a-foot')!.nextElementSibling, 'Entfernen');
    expect(q('.win-house--scene [data-part="log"]')).not.toBeNull();
    expect(asked()).toEqual({ head: 'Altes Notebook entfernen?', sub: 'Der Schlüssel verschwindet mit seinem Protokoll aus der Liste.' });
    await click(primary());
    expect(primary().textContent?.trim()).toBe('Wirklich entfernen?');
    await click(primary());
    expect(sent).toEqual([{ method: 'DELETE', path: '/mcp/keys/r0000000000000000000000000000000', body: {} }]);
  });

  it('asks in a house window before a key may write', async () => {
    await mount();
    await click(q('[data-mcp="write"]'));
    expect(q('.win-house--scene [data-part="pencil"]')).not.toBeNull();
    expect(asked()).toEqual({ head: 'Claude Code schreiben lassen?', sub: 'Jede Änderung lässt sich rückgängig machen, endgültig gelöscht wird nie etwas.' });
  });

  it('asks in a house window before a key is replaced, then shows the new key once', async () => {
    list = settings({ signIn: false });
    await mount();
    await pick(q('[data-mcp="keys"]'), 'Ersetzen');
    expect(q('.win-house--scene [data-part="turn"]')).not.toBeNull();
    expect(asked()).toEqual({ head: 'Schlüssel für Claude Code ersetzen?', sub: 'Der alte gilt sofort nicht mehr, trag den neuen danach in jedem Client ein, der ihn nutzt.' });
    await click(primary());
    expect(primary().textContent?.trim()).toBe('Wirklich ersetzen?');
    expect(sent).toEqual([]);
    await click(primary());
    expect(sent).toEqual([{ method: 'POST', path: '/mcp/keys/a0000000000000000000000000000000/rotate', body: {} }]);
    expect(q('.house-head')?.textContent).toBe('Neuer Schlüssel');
    expect(document.querySelector('.win-house')?.innerHTML).toContain('ccmcp_rotated');
  });
});
