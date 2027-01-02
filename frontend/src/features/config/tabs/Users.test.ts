import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import WindowHost from '@/core/WindowHost.vue';
import { winStack } from '@/core/windows';
import { addMessages } from '@/i18n';
import { reauthClient } from '@/signin/kit';
import { askForPassword } from '@/signin/reauth';
import { useUser } from '@/stores/user';
import de from '../de.json';
import Users from './Users.vue';

type Sent = { method: string; path: string; body: Record<string, unknown> };
let sent: Sent[] = [];
let fresh = false;
const user = (name: string, more: Record<string, unknown> = {}) => ({
  id: name, name, full: name, role: 'user', scope: '/mnt/user', groups: [], loginMethod: 'password', twofa: false, passkeys: 0,
  blocked: false, owner: false, last: null, pwChanged: null, ...more,
});
const USERS = [user('jdp', { role: 'admin', owner: true }), user('anna', { blocked: true }), user('ben')];
const GROUPS = [{ name: 'Familie', note: '', members: ['anna', 'ben'] }];
const SHARES = [{ owner: 'ben' }, { owner: 'ben' }];

function answer(status: number, body?: unknown) {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json' } });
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
  if (path === '/api/signin/v1/options') return answer(200, { open: false, owner: false, minPassword: 12, signedIn: true, passkeys: false, services: [] });
  if (path === '/admin/users' && method === 'GET') return answer(200, { items: USERS });
  if (path === '/admin/groups') return answer(200, { items: GROUPS });
  if (path === '/admin/shares') return answer(200, SHARES);
  if (path.startsWith('/admin/users') && method !== 'GET') {
    if (body.password && !fresh) return answer(403, { status: 403, code: 'signInAgain', params: { askPassword: true }, detail: 'sign in again' });
    return answer(200, { ...user(String(body.name ?? 'x')), ...(body.password && String(body.password).length < 12 ? { short: true } : {}) });
  }
  if (path.startsWith('/fs/list')) return answer(200, { path: '/mnt/user', items: [] });
  return answer(200, { items: [] });
}

beforeAll(() => {
  addMessages('config', { de });
});
beforeEach(() => {
  setActivePinia(createPinia());
  sent = [];
  fresh = false;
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
async function mount() {
  useUser().me = { name: 'jdp', full: 'jdp', role: 'admin' };
  stopAsking = askForPassword(reauthClient.reauth, () => 'jdp');
  app = createApp({ render: () => [h(Users), h(WindowHost)] });
  app.mount(document.body.appendChild(document.createElement('div')));
  await settle();
}
const q = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);
// The password question is the house window with the password field.
const passwordWin = () => document.querySelector('#reauth-password')?.closest<HTMLElement>('.win') ?? null;
const rows = () => [...document.querySelectorAll<HTMLElement>('[data-uopen]')].filter((r) => r.tagName !== 'BUTTON');
const type = async (sel: string, text: string) => {
  const input = q<HTMLInputElement>(sel)!;
  input.value = text;
  input.dispatchEvent(new Event('input'));
  await settle();
};
const primary = () => [...document.querySelectorAll<HTMLButtonElement>('[data-f]')].at(-1)!;

describe('the users tab', () => {
  it('marks the owner and the blocked accounts, and offers no removal for the owner', async () => {
    await mount();
    const [owner, anna, ben] = rows();
    expect(owner!.textContent).toContain('Eigentümer');
    expect(anna!.textContent).toContain('Gesperrt');
    expect(ben!.textContent).not.toContain('Gesperrt');
    expect(owner!.querySelectorAll('button').length).toBeLessThan(ben!.querySelectorAll('button').length);
  });

  it('unblocks an account from its window', async () => {
    await mount();
    rows()[1]!.click();
    await settle();
    const toggle = q('#a-ublocked')!;
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    toggle.click();
    await settle();
    primary().click();
    await settle();
    expect(sent.at(-1)).toMatchObject({ method: 'PATCH', path: '/admin/users/anna', body: { blocked: false } });
  });

  it('offers no block for the owner', async () => {
    await mount();
    rows()[0]!.click();
    await settle();
    expect(q('#a-ublocked')).toBeNull();
  });

  it('takes a short password for a new account and only points out that it is short', async () => {
    fresh = true;
    await mount();
    q<HTMLButtonElement>('[data-uadd]')!.click();
    await settle();
    await type('#a-uname', 'carla');
    await type('#a-upw', 'kurz');
    await type('#a-upw-confirm', 'kurz');
    expect(document.querySelector('.glim-field-note')?.textContent).toContain('12');
    primary().click();
    await settle();
    expect(sent.at(-1)).toMatchObject({ method: 'POST', path: '/admin/users', body: { name: 'carla', password: 'kurz' } });
    expect(winStack).toHaveLength(0);
  });

  it('creates no account while the password and its repetition differ', async () => {
    await mount();
    q<HTMLButtonElement>('[data-uadd]')!.click();
    await settle();
    await type('#a-uname', 'carla');
    await type('#a-upw', 'ein-langes-passwort');
    await type('#a-upw-confirm', 'ein-anderes-passwort');
    primary().click();
    await settle();
    expect(sent).toEqual([]);
    expect(winStack).toHaveLength(1);
  });

  it('asks for the own password before a new account gets its password, and sends it again', async () => {
    await mount();
    q<HTMLButtonElement>('[data-uadd]')!.click();
    await settle();
    await type('#a-uname', 'carla');
    await type('#a-upw', 'ein-langes-passwort');
    await type('#a-upw-confirm', 'ein-langes-passwort');
    primary().click();
    await settle();
    await type('#reauth-password', 'geheim');
    passwordWin()!.querySelector<HTMLButtonElement>('.glim-btn--accent')!.click();
    await settle();
    const posts = sent.filter((s) => s.method === 'POST').map((s) => s.path);
    expect(posts).toEqual(['/admin/users', '/api/signin/v1/me/confirm', '/admin/users']);
    expect(winStack).toHaveLength(0);
  });
});

describe('removing from the users tab', () => {
  const remove = async (row: Element) => {
    (row.querySelector('.glim-list-row-more') as HTMLElement).click();
    await settle();
    ([...document.querySelectorAll<HTMLElement>('.glim-menu [role="menuitem"]')].find((m) => m.textContent?.includes('Entfernen')))!.click();
    await settle();
  };
  const verbTwice = async () => {
    primary().click();
    await settle();
    expect(primary().textContent?.trim()).toBe('Wirklich entfernen?');
    expect(sent).toEqual([]);
    primary().click();
    await settle();
  };

  it('asks in a house window before a user goes, naming the shares that end with them', async () => {
    await mount();
    await remove(rows()[2]!);
    expect(q('.win-house--scene [data-part="person"]')).not.toBeNull();
    expect(q('.house-head')!.textContent).toBe('ben entfernen?');
    expect(q('.house-sub')!.textContent).toBe('Die Anmeldung und die 2 Freigaben enden, die Dateien bleiben, wo sie sind.');
    await verbTwice();
    expect(sent).toEqual([{ method: 'DELETE', path: '/admin/users/ben', body: {} }]);
  });

  it('asks in a house window before a group goes, and says its members stay', async () => {
    await mount();
    await remove(document.querySelector('[data-gopen]')!);
    expect(q('.win-house--scene [data-part="front"]')).not.toBeNull();
    expect(q('.house-head')!.textContent).toBe('Gruppe Familie entfernen?');
    expect(q('.house-sub')!.textContent).toBe('Ihre Zugriffsregeln gehen mit, die Mitglieder bleiben als Benutzer.');
    await verbTwice();
    expect(sent).toEqual([{ method: 'DELETE', path: '/admin/groups/Familie', body: {} }]);
  });
});
