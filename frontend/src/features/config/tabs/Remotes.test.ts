import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { IconCheck, IconPencil, IconTrash } from '@glimstone/vue';
import { type Component, createApp, h, nextTick, render } from 'vue';
import type { Remote, RemoteCatalog, RemoteTest } from '@/api/admin';
import { toasts } from '@/core/toast';
import { addMessages, setLanguage } from '@/i18n';
import en from '../en.json';
import { loadMarks } from '../remotes';
import Remotes from './Remotes.vue';

const CATALOG: RemoteCatalog = {
  types: [{ id: 'webdav', description: 'WebDAV', featured: true, oauth: false, pathHint: 'folder', options: [] }, { id: 'alias', description: 'Alias', featured: false, oauth: false, pathHint: 'folder', options: [] }],
  providers: [{ id: 'nextcloud', backend: 'webdav', preset: { vendor: 'nextcloud' } }, { id: 'alias', backend: 'alias' }],
  unlisted: [],
};
const remote = (name: string, more: Partial<Remote>): Remote => ({
  name, type: 'webdav', path: '', mount: `/remotes/${name}`, label: '', mounted: true, mountOnStart: true, params: {}, ...more,
});

type Sent = { method: string; path: string; body: Record<string, unknown> };
let sent: Sent[] = [];
let remotes: Remote[] = [];
let tested: RemoteTest;
let answerTest: Promise<void>;
let answerMount: Promise<void>;
let refused = '';
let rclone = { installed: true, running: true };

function answer(status: number, body?: unknown) {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json' } });
}
async function server(url: string, init: RequestInit = {}) {
  const path = new URL(url, 'http://cc.test').pathname.replace('/api/v1', ''), method = init.method ?? 'GET';
  const body = init.body ? JSON.parse(String(init.body)) : {};
  if (method !== 'GET') sent.push({ method, path, body });
  if (refused && method !== 'GET') return answer(400, { title: 'Bad Request', status: 400, detail: refused });
  if (path === '/remotes' && method === 'GET') return answer(200, { remotes, rclone });
  if (path === '/remotes/types') return answer(200, CATALOG);
  if (path === '/admin/app') return answer(200, { remotes: { automount: true, cache: 'writes', cacheSize: 50 } });
  if (path === '/system') return answer(200, { deployment: 'container', tools: { rclone: { available: true, version: 'v1.71.0', path: '/usr/bin/rclone' } } });
  if (path === '/remotes/test') {
    await answerTest;
    return answer(200, tested);
  }
  const mount = /^\/remotes\/([^/]+)\/(mount|unmount)$/.exec(path);
  if (mount) {
    await answerMount;
    remotes = remotes.map((r) => (r.name === mount[1] ? { ...r, mounted: mount[2] === 'mount' } : r));
    return answer(200, remotes.find((r) => r.name === mount[1]));
  }
  return answer(204);
}

beforeAll(async () => {
  addMessages('config', { en });
  setLanguage('en');
  await loadMarks();
});
beforeEach(() => {
  sent = [];
  refused = '';
  rclone = { installed: true, running: true };
  toasts.splice(0);
  remotes = [
    remote('nextcloud', { provider: 'nextcloud', params: { url: 'https://cloud.example', vendor: 'nextcloud' }, secrets: ['pass'] }),
    remote('backups', { type: 'alias', provider: 'alias', mounted: false, params: { remote: '/mnt/user/backups' } }),
  ];
  tested = { ok: true, entries: 3, free: 2 * 1024 ** 3 };
  answerTest = Promise.resolve();
  answerMount = Promise.resolve();
  vi.stubGlobal('fetch', vi.fn(server));
});

let app: ReturnType<typeof createApp> | undefined;
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = '';
});

const settle = async () => {
  for (let i = 0; i < 8; i++) {
    await new Promise((r) => setTimeout(r, 0));
    await nextTick();
  }
};
async function open() {
  app = createApp(Remotes);
  app.mount(document.body.appendChild(document.createElement('div')));
  await settle();
}
const row = (name: string) => document.querySelector<HTMLElement>(`[data-glim="ConnectionRow"][aria-label="${name}"]`)!;
const button = (name: string, which: string) => row(name).querySelector<HTMLButtonElement>(`[data-connection="${which}"]`)!;
const mountButton = (name: string) => button(name, 'mount');
// The button's title shows in GlimStone's bubble while it has the focus or the pointer.
async function bubble(el: HTMLElement) {
  el.focus();
  el.dispatchEvent(new Event('pointerenter'));
  el.dispatchEvent(new Event('mouseenter'));
  await settle();
  return document.body.textContent ?? '';
}
const click = async (el: Element) => {
  (el as HTMLElement).click();
  await settle();
};

describe('mounting', () => {
  it('names the rclone that mounts the remotes', async () => {
    await open();
    const line = [...document.querySelectorAll('.glim-field-row')].find((r) => r.textContent?.includes('rclone'))!;
    expect(line.textContent).toContain('v1.71.0, /usr/bin/rclone');
  });
});

describe('the list of remotes', () => {
  it('shows each remote as a connection row with its logo, what it is and where it is mounted', async () => {
    await open();
    expect([...document.querySelectorAll('[data-glim="ConnectionRow"]')].map((r) => r.getAttribute('aria-label'))).toEqual(['nextcloud', 'backups']);
    expect(row('nextcloud').querySelector('.glim-connection-status')?.textContent).toBe('Nextcloud');
    expect(row('nextcloud').querySelector('.a-conn-path')?.textContent).toBe('/remotes/nextcloud');
    expect(row('nextcloud').querySelector('.glim-connection-tile svg')).not.toBeNull();
    expect(row('backups').querySelector('.glim-connection-status')?.textContent).toBe('Alias');
  });

  it('marks a remote that is not mounted or failed to mount with a badge', async () => {
    remotes[0] = { ...remotes[0]!, error: 'connection refused' };
    await open();
    expect(row('nextcloud').querySelector('.glim-connection-badges')?.textContent).toContain('Error');
    expect(row('backups').querySelector('.glim-connection-badges')?.textContent).toContain('Unmounted');
  });

  it('says in the words of the interface why a remote is not mounted', async () => {
    remotes[0] = { ...remotes[0]!, error: 'the sentence of the server', errorCode: 'ownFolder', errorParams: { path: '/config' } };
    await open();
    expect(row('nextcloud').querySelector('.glim-connection-badges')?.innerHTML).toContain("/config holds CannonCommander's own data, so it stays closed here");
  });

  it('leaves the glyphs of Test, Edit and Remove to GlimStone', async () => {
    await open();
    const drawn = (glyph: Component) => {
      const box = document.createElement('div');
      render(h(glyph), box);
      return box.querySelector('path')?.getAttribute('d');
    };
    const shown = (which: string) => button('nextcloud', which).querySelector('.glim-btn-glyph path')?.getAttribute('d');
    expect(shown('test')).toBe(drawn(IconCheck));
    expect(shown('edit')).toBe(drawn(IconPencil));
    expect(shown('remove')).toBe(drawn(IconTrash));
  });

  it('tests a saved remote under its own name and says in the button how it went', async () => {
    await open();
    let go = () => {};
    answerTest = new Promise((r) => { go = r; });
    button('nextcloud', 'test').click();
    await settle();
    expect(button('nextcloud', 'test').getAttribute('aria-busy')).toBe('true');
    expect(sent.at(-1)).toMatchObject({ path: '/remotes/test', body: { name: 'nextcloud', type: 'webdav', params: { url: 'https://cloud.example', vendor: 'nextcloud' } } });
    go();
    await settle();
    expect(button('nextcloud', 'test').classList).toContain('glim-btn--ok');
    expect(await bubble(button('nextcloud', 'test'))).toContain('Connected, 2 GB free');
  });

  it('turns the test red with what went wrong', async () => {
    tested = { ok: false, entries: 0, failure: 'timeout' };
    await open();
    await click(button('nextcloud', 'test'));
    expect(button('nextcloud', 'test').classList).toContain('glim-btn--danger');
    expect(await bubble(button('nextcloud', 'test'))).toContain('The remote didn\'t answer in time');
  });

  it('gives the reason of the server when it refuses a test or a mount', async () => {
    refused = "/config holds CannonCommander's own data, so a remote cannot open it";
    await open();
    await click(button('backups', 'test'));
    const said = await bubble(button('backups', 'test'));
    expect(said).toContain(refused);
    expect(said).not.toContain('rclone says');
    await click(mountButton('backups'));
    expect(toasts.map((x) => x.text)).toEqual([refused]);
  });

  it('says which option of a remote starts a program', async () => {
    remotes[0] = { ...remotes[0]!, programs: ['bearer_token_command', 'ssh'] };
    await open();
    expect(row('nextcloud').querySelector('.glim-connection-badges')?.textContent).toContain('Starts a program: bearer_token_command, ssh');
    expect(row('backups').querySelector('.glim-connection-badges')?.textContent).not.toContain('Starts a program');
  });

  it('mounts and unmounts from the row, as its first button', async () => {
    await open();
    const order = (name: string) => [...row(name).querySelectorAll<HTMLElement>('.glim-connection-actions [data-connection]')].map((b) => b.dataset.connection);
    expect(order('nextcloud')).toEqual(['mount', 'test', 'edit', 'remove']);
    expect(mountButton('nextcloud').textContent?.trim()).toBe('Unmount');
    expect(mountButton('backups').textContent?.trim()).toBe('Mount');
    let go = () => {};
    answerMount = new Promise((r) => { go = r; });
    mountButton('nextcloud').click();
    await settle();
    expect(mountButton('nextcloud').getAttribute('aria-busy')).toBe('true');
    go();
    await settle();
    expect(sent.at(-1)).toMatchObject({ method: 'POST', path: '/remotes/nextcloud/unmount' });
    expect(mountButton('nextcloud').getAttribute('aria-busy')).toBeNull();
    expect(mountButton('nextcloud').textContent?.trim()).toBe('Mount');
    expect(order('nextcloud')).toEqual(['mount', 'test', 'edit', 'remove']);
  });

  it('opens a remote to edit from its row', async () => {
    await open();
    await click(button('backups', 'edit'));
    expect([...document.querySelectorAll('[data-glim-title]')].map((w) => w.getAttribute('data-glim-title'))).toContain('Edit remote');
  });
});

describe('adding', () => {
  const addCard = () => document.querySelector<HTMLElement>(`[data-glim="Card"][data-glim-title="${en.remotes.add}"]`)!;
  const tiles = () => [...addCard().querySelectorAll<HTMLButtonElement>('.glim-choice')];
  const windowTitles = () => [...document.querySelectorAll('[data-glim-title]')].map((w) => w.getAttribute('data-glim-title'));

  it('offers a cloud, object storage and a server as tiles with their pictures, above the remotes', async () => {
    await open();
    expect(tiles().map((b) => b.querySelector('.glim-choice-title')?.textContent)).toEqual([en.remotes.cloudTile, en.remotes.g.storage, en.remotes.serverTile]);
    expect(tiles().map((b) => b.querySelector('.glim-choice-sub')?.textContent)).toEqual([en.remotes.cloudSub, en.remotes.storageSub, en.remotes.serverSub]);
    expect(tiles().every((b) => b.querySelector('.glim-choice-art svg'))).toBe(true);
    const cards = [...document.querySelectorAll<HTMLElement>('[data-glim="Card"]')].map((c) => c.dataset.glimTitle);
    expect(cards.slice(0, 2)).toEqual([en.remotes.add, en.remotes.title]);
  });

  it('opens the products of the picked tile only, under its own title', async () => {
    await open();
    await click(tiles()[2]!);
    expect(windowTitles()).toContain(en.remotes.addServer);
    const shown = [...document.querySelectorAll('.glim-provider-pick .glim-readme-btn-name')].map((b) => b.textContent?.trim());
    expect(shown).toContain(en.remotes.p.alias);
    expect(shown).not.toContain('Nextcloud');
  });

  it('leaves out the card of the remotes while there is none', async () => {
    remotes = [];
    await open();
    expect(document.querySelector(`[data-glim="Card"][data-glim-title="${en.remotes.title}"]`)).toBeNull();
    expect(tiles()).toHaveLength(3);
  });
});

describe('without rclone', () => {
  const card = () => document.querySelector<HTMLElement>(`[data-glim="Card"][data-glim-title="${en.remotes.add}"]`)!;

  it('explains at the card title how rclone comes to this server', async () => {
    remotes = [];
    rclone = { installed: false, running: false };
    await open();
    expect(card().textContent).toContain(en.remotes.noRclone);
    expect(card().querySelector('.glim-info-icon')?.getAttribute('aria-label')).toBe(en.remotes.noRcloneHint);
    expect(card().querySelector('.glim-choice')).toBeNull();
  });

  it('keeps the card title plain while rclone is there', async () => {
    remotes = [];
    await open();
    expect(card().querySelector('.glim-info-icon')).toBeNull();
  });
});
