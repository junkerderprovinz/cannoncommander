import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api, toItem } from '@/api/client';
import { action, actions } from '@/core/actions';
import { prefs } from '@/core/prefs';
import { toasts } from '@/core/toast';
import { emit } from '@/api/sse';
import { createFixture } from '../../scripts/fixture.js';
import { newTab, usePanels } from './panels';
import { useUser } from './user';

const fx = createFixture();
const closed = new Set<string>();
// Folders whose listing waits until the test lets it through.
const held = new Map<string, Promise<void>>();
function holdBack(path: string) {
  const gate = { open: () => {}, fail: (_e: unknown) => {} };
  held.set(path, new Promise<void>((resolve, reject) => Object.assign(gate, { open: resolve, fail: reject })));
  return gate;
}
const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  setActivePinia(createPinia());
  vi.restoreAllMocks();
  history.replaceState(null, '', '/');
  Object.assign(prefs, { dual: true, syncBrowse: false, showHidden: false, foldersFirst: true, folderViews: {}, folderGroups: {}, folderTiles: {}, startFolder: '/mnt/user/downloads', restoreSession: true, session: null });
  toasts.splice(0);
  closed.clear();
  held.clear();
  vi.spyOn(api, 'fsList').mockImplementation(async (path) => {
    await held.get(path);
    if (closed.has(path)) throw new ApiError(403);
    const got = fx.list(path);
    if (!got) throw new ApiError(404);
    return { path, items: got.items.map(toItem), etag: path };
  });
  vi.spyOn(api, 'fsTree').mockImplementation(async (path) => fx.tree(path) ?? { path, items: [] });
  vi.spyOn(api, 'fsMeta').mockImplementation(async (paths, columns) => fx.meta({ paths, columns }).items);
  vi.spyOn(api, 'search').mockImplementation(async (path, q, hidden) => {
    const got = fx.search(path, { q, hidden })!;
    return { items: got.items.map((h) => ({ ...toItem(h), at: h.at })), more: !!got.more };
  });
});

async function panels() {
  const F = usePanels();
  await settle();
  return F;
}
const names = (F: ReturnType<typeof usePanels>, i = 0) => F.entries(i).map((k) => k.name);

describe('a folder that takes its time to read', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('says it is on its way only after a moment, with the old folder still shown', async () => {
    const F = await panels();
    vi.useFakeTimers();
    const gate = holdBack('/mnt/user/filme');
    const going = F.go('/mnt/user/filme');
    await vi.advanceTimersByTimeAsync(299);
    expect(F.waiting(0)).toBe('');
    expect(F.T().path).toBe('/mnt/user/downloads');
    await vi.advanceTimersByTimeAsync(1);
    expect(F.waiting(0)).toBe('/mnt/user/filme');
    expect(F.waiting(1)).toBe('');
    gate.open();
    expect(await going).toBe(true);
    expect(F.waiting(0)).toBe('');
    expect(F.T().path).toBe('/mnt/user/filme');
  });

  it('stays in the folder opened after it when it answers late', async () => {
    const F = await panels();
    vi.useFakeTimers();
    const gate = holdBack('/mnt/user/filme');
    const first = F.go('/mnt/user/filme');
    await vi.advanceTimersByTimeAsync(300);
    expect(await F.go('/mnt/user/isos')).toBe(true);
    expect(F.waiting(0)).toBe('');
    gate.open();
    expect(await first).toBe(false);
    expect(F.T().path).toBe('/mnt/user/isos');
    expect(F.T().hist).toEqual(['/mnt/user/downloads']);
  });

  it('stays in a folder from the cache opened while another is on its way', async () => {
    const F = await panels();
    await F.go('/mnt/user/isos');
    await F.go('/mnt/user/downloads');
    vi.useFakeTimers();
    const gate = holdBack('/mnt/user/filme');
    const first = F.go('/mnt/user/filme');
    await F.go('/mnt/user/isos');
    await vi.advanceTimersByTimeAsync(400);
    expect(F.waiting(0)).toBe('');
    gate.open();
    expect(await first).toBe(false);
    expect(F.T().path).toBe('/mnt/user/isos');
  });

  it('stops waiting when the folder cannot be read', async () => {
    const F = await panels();
    vi.useFakeTimers();
    const gate = holdBack('/mnt/user/filme');
    const going = F.go('/mnt/user/filme');
    await vi.advanceTimersByTimeAsync(300);
    expect(F.waiting(0)).toBe('/mnt/user/filme');
    gate.fail(new ApiError(500, { type: 'about:blank', title: 'Bad Gateway', status: 500, detail: 'Die Freigabe antwortet nicht' }));
    expect(await going).toBe(false);
    expect(F.waiting(0)).toBe('');
    expect(F.T().path).toBe('/mnt/user/downloads');
    expect(toasts.at(-1)).toMatchObject({ kind: 'warn' });
  });
});

describe('panels', () => {
  it('opens the folder named in the address first', async () => {
    history.replaceState(null, '', '/#/mnt/user/isos');
    const F = await panels();
    expect(F.T(0).path).toBe('/mnt/user/isos');
    expect(names(F)).toContain('Win11_24H2_German_x64.iso');
  });

  it('keeps the way back and forth, and stays put when a folder is not there', async () => {
    const F = await panels();
    await F.go('/mnt/user/filme');
    await F.go('/mnt/user/filme/Sintel (2010)');
    expect(F.T().hist).toEqual(['/mnt/user/downloads', '/mnt/user/filme']);
    expect(await F.go('/mnt/user/gibtsnicht')).toBe(false);
    expect(F.T().path).toBe('/mnt/user/filme/Sintel (2010)');
    expect(toasts.at(-1)).toMatchObject({ text: 'Den Ordner /mnt/user/gibtsnicht gibt es nicht', kind: 'warn' });
  });

  it('opens a new tab beside a locked one', async () => {
    const F = await panels();
    F.T().locked = true;
    await F.go('/mnt/user/isos');
    expect(F.P().tabs.map((t) => t.path)).toEqual(['/mnt/user/downloads', '/mnt/user/isos']);
    expect(F.P().cur).toBe(1);
  });

  it('puts the cursor on the folder it came out of', async () => {
    const F = await panels();
    await F.go('/mnt/user/fotos/2026');
    await F.open(0, { up: true });
    expect(F.T().path).toBe('/mnt/user/fotos');
    expect(F.entries()[F.T().cursor]!.name).toBe('2026');
  });

  it('puts the cursor on the folder it came out of when a crumb leads further up', async () => {
    const F = await panels();
    await F.go('/mnt/user/fotos/2026');
    await F.go('/mnt/user');
    expect(F.entries()[F.T().cursor]!.name).toBe('fotos');
  });

  it('puts the cursor back where it was when the way back leads into a folder', async () => {
    const F = await panels();
    await F.go('/mnt/user');
    F.T().cursor = F.entries().findIndex((k) => k.name === 'isos');
    await F.go('/mnt/user/isos');
    await F.go('/mnt/user/fotos/2026');
    for (const _ of [1, 2]) await F.go(F.T().hist.pop()!, 0, false);
    expect(F.T().path).toBe('/mnt/user');
    expect(F.entries()[F.T().cursor]!.name).toBe('isos');
  });

  it('starts at the top of a folder it has not been in', async () => {
    const F = await panels();
    await F.go('/mnt/user/isos');
    expect(F.T().cursor).toBe(0);
  });

  it('searches the folders below by default and only here when asked', async () => {
    const F = await panels();
    await F.go('/mnt/user');
    F.T().filter = '*.mkv';
    F.entries();
    await settle();
    expect(F.entries().map((k) => k.at)).toContain('/mnt/user/filme/Sintel (2010)');
    F.T().deep = false;
    expect(names(F)).toEqual([]);
    F.T().filter = 'film';
    expect(names(F)).toEqual(['filme']);
  });

  it('shows the files of every subfolder in the flat view', async () => {
    const F = await panels();
    await F.go('/mnt/user/filme');
    F.T().flat = true;
    F.entries();
    await settle();
    expect(F.entries().every((k) => !k.dir && k.at)).toBe(true);
    expect(names(F)).toContain('Tears of Steel (2012).mkv');
  });

  it('takes the other panel one step down along, where it can follow', async () => {
    const F = await panels();
    prefs.syncBrowse = true;
    await F.go('/mnt/user', 0);
    await F.go('/mnt/user', 1);
    await F.go('/mnt/user/filme', 0);
    expect(F.T(1).path).toBe('/mnt/user/filme');
    await F.go('/mnt/user', 0);
    expect(F.T(1).path).toBe('/mnt/user');
  });

  it('shows the folder of the volumes as drives unless it has a view of its own', async () => {
    const F = await panels();
    await F.go('/mnt');
    await settle();
    expect(F.viewOf(F.T())).toBe('drives');
    F.setView(F.T(), 'compact');
    expect(F.viewOf(F.T())).toBe('compact');
  });

  it('keeps the zoomed view and card size with the folder', async () => {
    const F = await panels();
    F.setZoom(F.T(), { view: 'large', tile: 200 });
    expect([F.viewOf(F.T()), F.tileOf(F.T())]).toEqual(['large', 200]);
    expect(F.tileOf(F.T(1))).toBeUndefined();
    F.setZoom(F.T(), { view: 'list' });
    expect([F.viewOf(F.T()), F.tileOf(F.T())]).toEqual(['list', undefined]);
  });

  it('shows a view picked from the menu at its own size again', async () => {
    const F = await panels();
    F.setZoom(F.T(), { view: 'gallery', tile: 320 });
    F.setView(F.T(), 'gallery');
    expect(F.tileOf(F.T())).toBeUndefined();
  });

  it('acts on the marked rows, or on the one under the cursor', async () => {
    const F = await panels();
    F.T().cursor = 1;
    expect(F.sel().map((k) => k.name)).toEqual([names(F)[1]]);
    F.T().marked = new Set(['album.flac', 'setup-notes.md']);
    expect(F.sel().map((k) => k.name).sort()).toEqual(['album.flac', 'setup-notes.md']);
  });

  it('groups a folder that keeps its grouping', async () => {
    const F = await panels();
    F.setGroup(F.T(), 'kind');
    expect(names(F).slice(0, 3)).toEqual(['unfertig', 'Big.Buck.Bunny.2008.1080p.mkv', 'album.flac']);
  });
});

describe('a folder that is not there', () => {
  const lastToast = () => toasts.at(-1)?.text;

  it('starts in the home folder the server names when no start folder was picked', async () => {
    prefs.startFolder = '';
    useUser().me = { name: 'jdp', full: 'jdp', role: 'admin', home: '/mnt/user/isos' };
    const F = await panels();
    expect([F.T(0).path, F.T(1).path]).toEqual(['/mnt/user/isos', '/mnt/user/isos']);
  });

  it('opens the nearest folder above a start folder that is gone and says so', async () => {
    prefs.startFolder = '/mnt/user/downloads/weg/tiefer';
    const F = await panels();
    await settle();
    expect(F.T(0).path).toBe('/mnt/user/downloads');
    expect(names(F)).toContain('setup-notes.md');
    expect(lastToast()).toBe('Den Ordner /mnt/user/downloads/weg/tiefer gibt es nicht, darum bist du jetzt in /mnt/user/downloads');
    expect(F.T(0).hist).toEqual([]);
  });

  it('goes up from a folder the user may not open', async () => {
    closed.add('/mnt/user/filme');
    prefs.startFolder = '/mnt/user/filme';
    const F = await panels();
    await settle();
    expect(F.T(0).path).toBe('/mnt/user');
    expect(lastToast()).toBe('Den Ordner /mnt/user/filme darfst du nicht öffnen, darum bist du jetzt in /mnt/user');
  });

  it('goes up from a restored tab whose folder is gone once it is shown', async () => {
    const F = await panels();
    F.P(0).tabs.push(newTab('/mnt/user/alt'));
    F.P(0).cur = 1;
    await settle();
    await settle();
    expect(F.T(0).path).toBe('/mnt/user');
    expect(F.P(0).tabs[0]!.path).toBe('/mnt/user/downloads');
  });

  it('leaves a folder that was deleted elsewhere while it was open', async () => {
    const F = await panels();
    await F.go('/mnt/user/fotos/2026');
    await settle();
    closed.add('/mnt/user/fotos/2026');
    emit({ type: 'fs.changed', topic: 'fs:/mnt/user/fotos/2026' });
    await settle();
    await settle();
    expect(F.T(0).path).toBe('/mnt/user/fotos');
    expect(lastToast()).toMatch(/^Den Ordner \/mnt\/user\/fotos\/2026 /);
  });

  it('opens a bookmark whose folder is gone at the nearest folder above it', async () => {
    const F = await panels();
    await F.reach('/mnt/user/filme/alt/teil');
    expect(F.T(0).path).toBe('/mnt/user/filme');
    expect(F.T(0).hist).toEqual(['/mnt/user/downloads']);
    expect(lastToast()).toBe('Den Ordner /mnt/user/filme/alt/teil gibt es nicht, darum bist du jetzt in /mnt/user/filme');
  });

  it('asks for the folders below a missing start folder only once', async () => {
    prefs.startFolder = '/mnt/user/weg';
    const F = await panels();
    await settle();
    expect(F.T(0).path).toBe('/mnt/user');
    expect(vi.mocked(api.fsTree).mock.calls.filter(([p]) => p === '/mnt/user/weg').length).toBeLessThanOrEqual(1);
  });

  it('follows a shortcut to a folder there, as Explorer does', async () => {
    const F = await panels();
    await F.go('/mnt/user/downloads');
    await F.open(0, { name: 'Fotos.lnk', dir: false, shortcut: { kind: 'lnk', target: 'D:/Bilder', path: '/mnt/user/fotos', dir: true } });
    expect(F.T().path).toBe('/mnt/user/fotos');
  });

  it('hands an internet shortcut and a launcher to the launcher of the desktop', async () => {
    const F = await panels();
    await F.go('/mnt/user/downloads');
    const launch = vi.fn();
    action('launch', { label: 'launch', run: launch });
    await F.open(0, { name: 'Wetter.url', dir: false, shortcut: { kind: 'url', target: 'https://wetter.example/' } });
    await F.open(0, { name: 'editor.desktop', dir: false, shortcut: { kind: 'desktop', target: 'gedit %U', name: 'Texteditor' } });
    expect(launch.mock.calls).toEqual([['/mnt/user/downloads/Wetter.url'], ['/mnt/user/downloads/editor.desktop']]);
    delete actions.launch;
  });
});

describe('the last session', () => {
  const last = { active: 1, panels: [{ cur: 1, tabs: ['/mnt/user/isos', '/mnt/user/filme'] }, { cur: 0, tabs: ['/mnt/user/fotos'] }] };
  const where = (F: ReturnType<typeof usePanels>) => ({ active: F.active, panels: F.panels.map((p) => ({ cur: p.cur, tabs: p.tabs.map((t) => t.path) })) });

  it('opens both panels with their tabs where the last session left them', async () => {
    prefs.session = last;
    const F = await panels();
    expect(where(F)).toEqual(last);
    expect(F.T().path).toBe('/mnt/user/fotos');
  });

  it('keeps where the panels are for the next start', async () => {
    const F = await panels();
    await F.go('/mnt/user/filme');
    F.active = 1;
    await settle();
    expect(prefs.session).toEqual(where(F));
  });

  it('starts in the start folder when restoring is switched off', async () => {
    Object.assign(prefs, { restoreSession: false, session: last });
    const F = await panels();
    expect(F.panels.map((p) => p.tabs.map((t) => t.path))).toEqual([['/mnt/user/downloads'], ['/']]);
  });

  it('lets a link to a folder win over the last session', async () => {
    prefs.session = last;
    history.replaceState(null, '', '/#/mnt/user/downloads');
    const F = await panels();
    expect(F.T(0).path).toBe('/mnt/user/downloads');
    expect(F.active).toBe(0);
  });

  it('ignores a kept session that does not fit', async () => {
    prefs.session = { active: 5, panels: [{ cur: 3, tabs: [] }] };
    const F = await panels();
    expect(F.T(0).path).toBe('/mnt/user/downloads');
    expect(F.active).toBe(0);
  });
});

describe('opening a file whose name tells nothing', () => {
  const opened = async (status: number) => {
    const F = await panels();
    await F.go('/mnt/user/downloads');
    prefs.dblclick = 'open';
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"text":""}', { status })));
    const edit = vi.fn(), view = vi.fn();
    action('edit', { label: 'edit', run: edit });
    action('view', { label: 'view', run: view });
    await F.open(0, { name: 'nfo', dir: false, kind: 'file', size: 59, time: status });
    vi.unstubAllGlobals();
    delete actions.edit;
    delete actions.view;
    return edit.mock.calls.length ? 'edit' : view.mock.calls.length ? 'view' : '';
  };

  it('takes it to the editor when it holds text, as a text file goes', async () => {
    expect(await opened(200)).toBe('edit');
  });

  it('shows it in the viewer when it holds no text', async () => {
    expect(await opened(415)).toBe('view');
  });
});
