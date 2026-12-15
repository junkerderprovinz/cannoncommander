import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { toasts } from '@/core/toast';
import configDe from '@/features/config/de.json';
import { loadMarks } from '@/features/config/remotes';
import { remotes } from '@/features/remotes/store';
import { addMessages, setLanguage } from '@/i18n';
import ConnectWin from './ConnectWin.vue';
import de from './de.json';
import en from './en.json';

const asked = vi.hoisted(() => ({ start: [] as (string | undefined)[] }));
vi.mock('@/features/config/wins/RemoteWin.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return { default: defineComponent({ props: ['remote', 'all', 'start'], setup: (p) => { asked.start.push(p.start); return () => h('div', { class: 'remote-win' }); } }) };
});
type Sent = { method: string; path: string; body: Record<string, unknown> };
let sent: Sent[] = [];
let answer: { status: number; body: unknown };

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json' } });
async function server(url: string, init: RequestInit = {}) {
  const path = new URL(url, 'http://cc.test').pathname.replace('/api/v1', ''), method = init.method ?? 'GET';
  if (method !== 'GET') sent.push({ method, path, body: init.body ? JSON.parse(String(init.body)) : {} });
  if (path === '/share-targets' && method === 'POST') return json(answer.status, answer.body);
  return json(200, { remotes: remotes.list, rclone: { installed: true, running: true } });
}

beforeAll(async () => {
  addMessages('share', { de, en });
  addMessages('config', { de: configDe });
  await setLanguage('de');
  await loadMarks();
});
beforeEach(() => {
  sent = [];
  answer = { status: 201, body: { id: 't1', kind: 'nextcloud', name: 'cloud.example.org', address: 'https://cloud.example.org', account: 'anna', default: false, caps: { expiry: true, limit: false, password: true } } };
  remotes.list = [{ name: 'drive-privat', type: 'drive', provider: 'gdrive', path: '', mount: '', label: '', mounted: true, mountOnStart: true }];
  vi.stubGlobal('fetch', vi.fn(server));
});

let app: ReturnType<typeof createApp> | undefined;
afterEach(() => {
  app?.unmount();
  toasts.splice(0);
  document.body.innerHTML = '';
});

const settle = async () => {
  for (let i = 0; i < 8; i++) {
    await new Promise((r) => setTimeout(r, 0));
    await nextTick();
  }
};
async function open(ownGone = false) {
  const events = { added: vi.fn(), close: vi.fn() };
  app = createApp({ render: () => h(ConnectWin, { ownGone, onAdded: events.added, onClose: events.close }) });
  app.mount(document.body.appendChild(document.createElement('div')));
  await settle();
  return events;
}
const q = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const tiles = () => [...document.querySelectorAll('.glim-provider-pick .glim-readme-btn-name')].map((b) => b.textContent?.trim());
const eyebrows = () => [...document.querySelectorAll('.glim-pick-section .glim-eyebrow')].map((x) => x.textContent?.trim());
const tile = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('.glim-provider-pick button.glim-readme-btn')].find((b) => b.querySelector('.glim-readme-btn-name')?.textContent === name)!;
const footButton = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.glim-modal-foot button')].find((b) => b.textContent?.trim() === label);
const click = async (el: Element | null | undefined) => {
  (el as HTMLElement).click();
  await settle();
};
const type = async (sel: string, text: string) => {
  const input = q<HTMLInputElement>(`${sel} input, input${sel}`)!;
  input.value = text;
  input.dispatchEvent(new Event('input'));
  await settle();
};

describe('the window that connects a share provider', () => {
  it('opens on the self-hosted sharers and the clouds rclone links to', async () => {
    await open();
    expect(q('[data-glim-title]')?.getAttribute('data-glim-title')).toBe('Anbieter anbinden');
    expect(eyebrows()).toEqual(['Selbst betrieben', 'Clouds über rclone']);
    expect(tiles()).toEqual(expect.arrayContaining(['CastleParcel', 'Nextcloud', 'Zipline', 'Gokapi', 'Google Drive', 'Dropbox', 'Anderes Fernziel']));
    expect(tiles()).toHaveLength(11);
  });

  it('offers the own link again only while it is gone, and connects it on the first click', async () => {
    await open();
    expect(tiles()).not.toContain('Eigener Link');
    app?.unmount();
    document.body.innerHTML = '';
    answer = { status: 201, body: { id: 'own', kind: 'own', name: 'CannonCommander', address: '', account: '', default: false, caps: { expiry: true, limit: true, password: true } } };
    const events = await open(true);
    expect(tiles()).toContain('Eigener Link');
    await click(tile('Eigener Link'));
    expect(sent.at(-1)).toEqual({ method: 'POST', path: '/share-targets', body: { kind: 'own' } });
    expect(events.added).toHaveBeenCalled();
    expect(events.close).toHaveBeenCalled();
  });

  it('lights every tile up in its brand colour and keeps the other remote last', async () => {
    await open();
    const lit = (name: string) => tile(name).closest('[style*="--provider-tile"]')?.getAttribute('style') ?? '';
    expect(lit('Dropbox')).toMatch(/--provider-tile:/);
    expect(lit('Gokapi')).toContain('#ff8800');
    expect(lit('CastleParcel')).toContain('#e8bc57');
    expect(tile('Gokapi').querySelector('image')).toBeNull();
    expect(tiles().at(-1)).toBe('Anderes Fernziel');
  });

  it('shows no search, and a typed letter does not narrow the tiles out of sight', async () => {
    await open();
    expect(q('.cc-pick-plain')).not.toBeNull();
    const before = tiles().length;
    tile('Dropbox').dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true }));
    await settle();
    expect(tiles()).toHaveLength(before);
  });

  it('asks a Nextcloud for its address, user and app password and says what disconnecting leaves behind', async () => {
    const events = await open();
    await click(tile('Nextcloud'));
    expect(q('[data-cf="address"]')).not.toBeNull();
    expect(q('[data-cf="user"]')).not.toBeNull();
    expect(q('.glim-subcard')).toBeNull();
    expect(q('[data-picked]')?.textContent).toContain('Nextcloud');
    expect(document.body.textContent).toContain('App-Passwort');
    expect(q('.cs-note')?.textContent).toBe('Trennst du Nextcloud später wieder, bleiben die Links, die darüber entstanden sind, dort bestehen.');
    await type('[data-cf="address"]', 'https://cloud.example.org');
    await type('[data-cf="user"]', 'anna');
    await type('[data-cf="token"]', 'geheim');
    await click(footButton('Verbinden'));
    expect(sent.at(-1)).toEqual({ method: 'POST', path: '/share-targets', body: { kind: 'nextcloud', address: 'https://cloud.example.org', user: 'anna', token: 'geheim' } });
    expect(events.added).toHaveBeenCalledWith(expect.objectContaining({ id: 't1' }));
    expect(events.close).toHaveBeenCalled();
    expect(toasts.at(-1)?.text).toBe('Nextcloud ist angebunden');
  });

  it('keeps the window open with the verdict of a failed test beside the button', async () => {
    answer = { status: 400, body: { type: '', title: '', status: 400, code: 'unreachable' } };
    const events = await open();
    await click(tile('Gokapi'));
    expect(document.body.textContent).toContain('API-Schlüssel');
    await type('[data-cf="address"]', 'https://g.example.org');
    await type('[data-cf="token"]', 'key');
    await click(footButton('Verbinden'));
    expect(q('.glim-window-start')?.textContent).toBe('Der Server antwortet nicht. Stimmt die Adresse, und ist er von hier aus erreichbar?');
    expect(footButton('Verbinden')!.classList).toContain('glim-btn--danger');
    expect(events.close).not.toHaveBeenCalled();
  });

  it('does not ask the server before the fields it needs are filled', async () => {
    await open();
    await click(tile('CastleParcel'));
    await click(footButton('Verbinden'));
    expect(sent).toEqual([]);
    expect(toasts.at(-1)?.text).toBe('Adresse fehlt noch');
  });

  it('connects a cloud through a remote of that cloud', async () => {
    await open();
    await click(tile('Google Drive'));
    expect(q('[data-cf="address"]')).toBeNull();
    await click(footButton('Verbinden'));
    expect(sent.at(-1)?.body).toEqual({ kind: 'rclone', remote: 'drive-privat' });
  });

  it('offers to set up a remote for a cloud there is none for yet', async () => {
    await open();
    await click(tile('Dropbox'));
    expect(document.body.textContent).toContain('Für Dropbox hast du noch kein Fernziel.');
    expect(q('[data-cf="new-remote"]')).not.toBeNull();
  });

  it('sets up a remote for the cloud it was picked for', async () => {
    await open();
    await click(tile('Dropbox'));
    await click(q('[data-cf="new-remote"]'));
    expect(q('.remote-win')).not.toBeNull();
    expect(asked.start.at(-1)).toBe('dropbox');
  });
});
