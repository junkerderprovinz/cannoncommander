// The file manager's state: one or two panels, each with its own tabs, history, selection and filter.
import { defineStore } from 'pinia';
import { computed, reactive, ref, toRef, watch, watchEffect } from 'vue';
import { ApiError } from '@/api/client';
import { actions, run, setActionContext } from '@/core/actions';
import { extend } from '@/core/extend';
import { now } from '@/core/format';
import { setBookmarkEntries } from '@/core/menus';
import { hashPath, pushNav, setNavSource, syncHash } from '@/core/nav';
import { prefs, setPref } from '@/core/prefs';
import { toast } from '@/core/toast';
import { go as goView, view } from '@/core/views';
import type { WinEntry } from '@/core/windows';
import { Columns } from '@/files/columns';
import { type Entry, groupEntries, nameMatcher, shown, sortEntries, toEntry } from '@/files/entries';
import { recordVisit } from '@/files/frequent';
import { nameTellsNothing, textInside } from '@/files/sniff';
import { inArchive, join, parent, split } from '@/files/paths';
import { viewOf } from '@/files/views';
import type { Zoom } from '@/files/zoom';
import { t as tr } from '@/i18n';
import { useClipboard } from './clipboard';
import { useListing } from './listing';
import { useUser } from './user';

export interface Tab {
  path: string;
  marked: Set<string>;
  cursor: number;
  sort: string;
  dir: number;
  filter: string;
  qf: boolean;
  hist: string[];
  fwd: string[];
  editPath: boolean;
  locked?: boolean;
  pathOpen?: boolean;
  deep?: boolean;
  flat?: boolean;
  // The id of the saved search the tab lists instead of its folder.
  smart?: number | null;
  cacheOnly?: boolean;
}
export interface Panel { tabs: Tab[]; cur: number }
// A short word on a row, such as "kopiert", that a feature puts there and the next folder change takes away.
export interface RowMark { label: string; tone?: string }
// The kind link puts hard links instead of copies; the options are what the transfer window asked, and win is the
// window that goes on to show the job.
export interface TransferOptions { rule?: 'ask' | 'skip' | 'replace' | 'both' | 'newer'; verify?: boolean; win?: WinEntry }
export interface Transfer extends TransferOptions { kind: 'copy' | 'move' | 'link'; items: Entry[]; dest: string; from: string }

// A folder that answers sooner opens without the panel saying it waits, so a quick one never flickers.
const WAIT_SHOWN = 300;

const ancestors = (path: string) => split(path).map((_, k, a) => '/' + a.slice(0, k + 1).join('/')).filter((p) => !p.includes('::'));

export const newTab = (path: string): Tab => ({ path, marked: new Set(), cursor: 0, sort: 'name', dir: 1, filter: '', qf: false, hist: [], fwd: [], editPath: false });

// Where both panels stood, kept for the next start.
interface Session { active: number; panels: { cur: number; tabs: string[] }[] }

// A kept session that does not fit two panels, such as one cut short, is left alone.
function fits(s: unknown): s is Session {
  const k = s as Session | null;
  return !!k && (k.active === 0 || k.active === 1) && Array.isArray(k.panels) && k.panels.length === 2
    && k.panels.every((p) => Array.isArray(p.tabs) && p.tabs.length > 0 && p.tabs.every((t) => typeof t === 'string')
      && Number.isInteger(p.cur) && p.cur >= 0 && p.cur < p.tabs.length);
}

export const usePanels = defineStore('panels', () => {
  const listing = useListing();
  const user = useUser();
  const home = user.me.home || '/';
  // A link to a folder says where to go, so it wins over the last session.
  const last = !hashPath() && prefs.restoreSession && fits(prefs.session) ? prefs.session : null;
  const active = ref(last?.active ?? 0);
  const panels = reactive<Panel[]>(last ? last.panels.map((p) => ({ cur: p.cur, tabs: p.tabs.map(newTab) })) : [
    { tabs: [newTab(hashPath() || prefs.startFolder || home)], cur: 0 },
    { tabs: [newTab(home)], cur: 0 },
  ]);
  // The tree opens down to every folder a panel starts in.
  const openTree = reactive(new Set(['/mnt', '/mnt/user', ...panels.flatMap((p) => ancestors(p.tabs[p.cur]!.path))]));
  const visited = ref<string[]>([]);
  const marks = reactive<Record<string, RowMark>[]>([{}, {}]);
  const clip = toRef(useClipboard(), 'clip');
  let following = false;

  const P = (i = active.value) => panels[i]!;
  const T = (i = active.value) => P(i).tabs[P(i).cur]!;
  const other = () => (prefs.dual ? 1 - active.value : active.value);

  const holdsVolumes = (path: string) => !!listing.trees.get(path)?.some((k) => k.total);
  const viewOfTab = (tab: Pick<Tab, 'path'>) => viewOf(tab.path, prefs.folderViews, holdsVolumes(tab.path));
  const tileOf = (tab: Pick<Tab, 'path'>): number | undefined => prefs.folderTiles?.[tab.path];
  // A wheel sends many events a second, so they change the view at once and are saved once it rests.
  let saving: ReturnType<typeof setTimeout> | undefined;
  function setZoom(tab: Pick<Tab, 'path'>, z: Zoom, save = true) {
    const tiles = { ...prefs.folderTiles };
    if (z.tile === undefined) delete tiles[tab.path];
    else tiles[tab.path] = z.tile;
    prefs.folderTiles = tiles;
    prefs.folderViews = { ...prefs.folderViews, [tab.path]: z.view };
    clearTimeout(saving);
    if (save) setPref('folderViews', prefs.folderViews);
    else saving = setTimeout(() => setPref('folderViews', prefs.folderViews), 300);
  }
  const setView = (tab: Pick<Tab, 'path'>, id: string) => setZoom(tab, { view: id });
  const groupOf = (tab: Pick<Tab, 'path'>) => prefs.folderGroups?.[tab.path] || '';
  const setGroup = (tab: Pick<Tab, 'path'>, id: string) => setPref('folderGroups', { ...prefs.folderGroups, [tab.path]: id });

  // A filter searches the folders below by default; "only here" filters the rows already read.
  function source(tab: Tab): Entry[] | null {
    const keep = shown(prefs.showHidden, prefs.showSystem);
    if (tab.filter && tab.deep !== false) return listing.search(tab.path, tab.filter, prefs.showHidden).items.filter(keep).map(toEntry);
    if (tab.flat) return listing.search(tab.path, '*', prefs.showHidden).items.filter((k) => keep(k) && !k.dir).map(toEntry);
    const got = listing.lists.get(tab.path);
    return got ? got.items.filter(keep).map(toEntry) : null;
  }

  const tagMatch = (path: string) => (k: Entry, word: string) => extend.tagMatchers.some((fn) => fn(k, word, path));

  function compute(i: number): Entry[] {
    const tab = T(i);
    let list = source(tab);
    if (!list) return [];
    if (tab.filter && tab.deep === false) list = list.filter((k) => nameMatcher(tab.filter, tagMatch(tab.path) as never)({ ...k, at: tab.path }));
    for (const f of extend.entryFilters) list = f(list, tab.path, i);
    for (const k of list) {
      const m = listing.metaOf(k.at || tab.path, k.name);
      if (m) k.meta = m;
    }
    sortEntries(list, { sort: tab.sort, dir: tab.dir, foldersFirst: prefs.foldersFirst, comparer: Columns.comparer(tab.sort) });
    return groupEntries(list, groupOf(tab), now());
  }
  const entriesOf = computed(() => panels.map((_, i) => compute(i)));
  const entries = (i = active.value) => entriesOf.value[i]!;
  const volume = (i = active.value) => listing.lists.get(T(i).path)?.volume;
  const loaded = (i = active.value) => {
    const tab = T(i);
    if (tab.filter && tab.deep !== false) return listing.search(tab.path, tab.filter, prefs.showHidden).done;
    if (tab.flat) return listing.search(tab.path, '*', prefs.showHidden).done;
    return listing.lists.has(tab.path);
  };

  function sel(i = active.value) {
    const tab = T(i), list = entries(i);
    const marked = list.filter((k) => tab.marked.has(k.name));
    if (marked.length) return marked;
    const c = list[tab.cursor];
    return c && !c.up ? [c] : [];
  }
  const cursorEntry = (i = active.value) => entries(i)[T(i).cursor];

  // The folder a tab is on its way to, once it has taken long enough to say so. Every move of a tab supersedes the
  // one before it, so a folder that answers late never takes the tab back from where it went since.
  const turns = new WeakMap<Tab, number>();
  const slow = reactive(new Map<Tab, string>());
  function supersede(tab: Tab) {
    const turn = (turns.get(tab) ?? 0) + 1;
    turns.set(tab, turn);
    slow.delete(tab);
    return turn;
  }
  const current = (tab: Tab, turn: number) => turns.get(tab) === turn;
  // The entry each folder had the cursor on when the tab left it.
  const spots = new WeakMap<Tab, Map<string, string>>();
  const spotsOf = (tab: Tab) => spots.get(tab) ?? spots.set(tab, new Map()).get(tab)!;
  const waiting = (i = active.value) => slow.get(T(i)) ?? '';

  // Puts the tab into a folder at once and says whether it moved. go() calls it once the folder is read; on its own it
  // suits a folder already in the cache, such as one the test shim walks into and sets the cursor in right after.
  // Without show the view stays where it is, for a tab that moves while the user looks at something else.
  function enter(path: string, i = active.value, record = true, show = true): boolean {
    const tab = T(i);
    supersede(tab);
    // A locked tab keeps its folder; going elsewhere from it opens the new folder in a tab beside it, as in Krusader.
    if (record && tab.locked && tab.path !== path && !following) {
      const p = P(i);
      p.tabs.splice(p.cur + 1, 0, newTab(path));
      p.cur += 1;
      enter(path, i, false);
      return false;
    }
    if (record && tab.path !== path) {
      tab.hist.push(tab.path);
      tab.fwd = [];
      if (!following) pushNav(i);
    }
    const from = tab.path, kept = spotsOf(tab), at = entries(i)[tab.cursor];
    if (at && !at.up) kept.set(from, at.name);
    Object.assign(tab, { path, marked: new Set(), cursor: 0, filter: '', qf: false, editPath: false, flat: false });
    // Up a level the cursor stands on the folder the way came from, back through the history where it stood before.
    const child = from.startsWith(path === '/' ? '/' : path + '/') ? split(from.slice(path.length))[0]?.replace('::', '') : undefined;
    const name = record ? child ?? kept.get(path) : kept.get(path) ?? child;
    if (name) tab.cursor = Math.max(0, entries(i).findIndex((k) => !k.up && k.name === name));
    visited.value = [path, ...visited.value.filter((p) => p !== path)].slice(0, 20);
    if (!inArchive(path)) recordVisit(path);
    ancestors(path).forEach((p) => openTree.add(p));
    marks.splice(0, 2, {}, {});
    if (show && view.id !== 'files') goView('files');
    syncHash();
    extend.afterGo.forEach((fn) => fn(path, i));
    return true;
  }

  // A folder not read yet is read before the tab moves, so one that is not there leaves the panel where it was. A
  // folder in the cache opens at once, as in the prototype, and is asked for again with its ETag behind it. Says
  // whether the tab got there.
  async function go(path: string, i = active.value, record = true): Promise<boolean> {
    for (const hook of extend.beforeGo) if ((await hook(path, i)) === false) return false;
    const tab = T(i), turn = supersede(tab);
    if (listing.lists.has(path)) listing.load(path).catch(() => {});
    else {
      const shown = setTimeout(() => { if (current(tab, turn)) slow.set(tab, path); }, WAIT_SHOWN);
      try {
        await listing.load(path);
      } catch (e) {
        if (current(tab, turn)) toast(e instanceof ApiError && e.status !== 404 ? e.message : tr('files.missing', { path }), 'warn');
        return false;
      } finally {
        clearTimeout(shown);
        if (current(tab, turn)) slow.delete(tab);
      }
      if (!current(tab, turn) || T(i) !== tab) return false;
    }
    const from = T(i).path;
    if (!enter(path, i, record)) return false;
    // Synchronised browsing: one step down or up in this panel takes the other panel the same step, where it can follow.
    if (prefs.syncBrowse && prefs.dual && record && !following) {
      const o = T(1 - i);
      const target = parent(path) === from ? join(o.path, split(path).pop()!) : parent(from) === path ? parent(o.path) : null;
      if (target) {
        following = true;
        await go(target, 1 - i).finally(() => { following = false; });
      }
    }
    return true;
  }

  const gone = (e: unknown): e is ApiError => e instanceof ApiError && (e.status === 404 || e.status === 403);
  const say = (e: unknown) => toast(e instanceof Error ? e.message : String(e), 'warn');
  const wentUp = (from: string, to: string, why: ApiError) => toast(tr(why.status === 403 ? 'files.closedUp' : 'files.missingUp', { path: from, here: to }), 'warn');

  // The nearest folder above path that is there and open to the user. / always is.
  async function above(path: string): Promise<string> {
    let at = path;
    do at = parent(at);
    while (at !== '/' && !(await listing.load(at).then(() => true, (e: unknown) => { if (gone(e)) return false; throw e; })));
    return at;
  }

  // A place kept from before, such as a bookmark, opens at the nearest folder above it when it is gone.
  async function reach(path: string, i = active.value): Promise<boolean> {
    const why = await listing.load(path).then(() => null, (e: unknown) => e);
    if (!why) return go(path, i);
    if (!gone(why)) {
      say(why);
      return false;
    }
    const to = await above(path);
    if (!(await go(to, i))) return false;
    wentUp(path, to, why);
    return true;
  }

  // A tab whose folder turns out to be gone, kept from an earlier visit or deleted while it was open, moves up to the
  // nearest folder that is there instead of standing empty.
  const climbing = new Set<string>();
  async function giveWay(i: number, from: string, why: ApiError) {
    const key = `${i}:${from}`;
    if (climbing.has(key)) return;
    climbing.add(key);
    try {
      const to = await above(from);
      if (T(i).path !== from) return;
      enter(to, i, false, false);
      wentUp(from, to, why);
    } catch (e) {
      say(e);
    } finally {
      climbing.delete(key);
    }
  }

  async function open(i: number, k: Partial<Entry> & { up?: boolean }): Promise<unknown> {
    const tab = T(i);
    // A hit from deeper down opens where it lives, so everything after works on real paths again.
    if (k.at && k.at !== tab.path) {
      if (k.dir) return go(join(k.at, k.name!), i);
      await go(k.at, i);
      const idx = entries(i).findIndex((e) => e.name === k.name);
      T(i).cursor = Math.max(0, idx);
      return idx >= 0 ? open(i, entries(i)[idx]!) : undefined;
    }
    if (k.up) {
      const from = split(tab.path).pop()!.replace('::', '');
      await go(parent(tab.path), i);
      const idx = entries(i).findIndex((e) => e.name === from);
      if (idx >= 0) T(i).cursor = idx;
      return;
    }
    if (k.link) {
      const target = await listing.load(k.link).catch(() => null);
      if (target) return go(k.link, i);
    }
    // An internet shortcut opens its address in the browser and a launcher of Linux asks before it starts its
    // program, as a double click does in Explorer and Nautilus.
    const sc = k.shortcut;
    if (sc && (sc.kind === 'url' || (sc.kind === 'desktop' && !sc.path)) && actions.launch) return run('launch', join(k.at || tab.path, k.name!));
    // A shortcut to a folder opens the folder, one to a file opens the file where it lies, as in Explorer.
    const to = k.shortcut?.path;
    if (to) {
      if (await listing.load(to).catch(() => null)) return go(to, i);
      if (parent(to) !== T(i).path) await go(parent(to), i);
      const idx = entries(i).findIndex((e) => e.name === split(to).pop());
      if (idx < 0) return;
      T(i).cursor = idx;
      return open(i, entries(i)[idx]!);
    }
    if (k.dir) return go(join(tab.path, k.name!), i);
    if (k.archive) return go(join(tab.path, k.name + '::'), i);
    const how = prefs.dblclick;
    // Only the desktop app has the launcher, and a file inside an archive has no place on disk to hand over.
    if (how === 'system' && actions.launch && !inArchive(tab.path)) return run('launch', join(k.at || tab.path, k.name!));
    if (how === 'download') return run('download');
    const text = () => ['text', 'code'].includes(k.kind!) || (nameTellsNothing({ name: k.name! }) && textInside(join(k.at || tab.path, k.name!), k));
    if (how === 'open' && actions.edit && (await text())) return run('edit');
    return run('view');
  }

  // Copy or move by dragging; the transfer window decides what happens to names that are already there.
  async function transfer(kind: Transfer['kind'], items: Entry[], dest: string, from = T().path, options: TransferOptions = {}) {
    if (inArchive(dest) || !(await listing.load(dest).catch(() => null))) return toast(tr('files.noTarget'), 'warn');
    if (dest === from) return toast(tr('files.sameFolder'), 'warn');
    let job: Transfer | null = { kind, items, dest, from, ...options };
    for (const step of extend.transferPipeline) {
      job = step(job as never) as Transfer | null;
      if (!job) return;
    }
    return run('transfer', job);
  }

  // Every tab shown gets its folder read, also one switched to without going anywhere, and its tree for the view.
  watch(() => panels.map((p) => p.tabs[p.cur]!.path), (paths) => {
    paths.forEach((p) => {
      if (!listing.lists.has(p)) listing.load(p).catch((e: unknown) => { if (!gone(e)) say(e); });
      if (!inArchive(p)) listing.tree(p).catch(() => {});
    });
  }, { immediate: true });
  watch(() => panels.map((p) => listing.missing.get(p.tabs[p.cur]!.path)), (whys) => {
    whys.forEach((why, i) => { if (why) giveWay(i, T(i).path, why); });
  }, { immediate: true });
  watchEffect(() => listing.setShown(panels.slice(0, prefs.dual ? 2 : 1).map((p) => p.tabs[p.cur]!.path)));

  // Stepping through our own entries also changes the hash; only a hash typed or opened from outside moves the panel.
  let fromHistory = false;
  addEventListener('popstate', (e) => {
    if ((e.state as { ccNav?: number } | null)?.ccNav === undefined) return;
    fromHistory = true;
    setTimeout(() => { fromHistory = false; }, 0);
  });
  addEventListener('hashchange', () => {
    const p = hashPath();
    if (fromHistory || !p || p === T().path) return;
    go(p);
  });

  watch(() => ({ active: active.value, panels: panels.map((p) => ({ cur: p.cur, tabs: p.tabs.map((tab) => tab.path) })) }),
    (s) => setPref('session', s));

  setActionContext({ sel: () => sel(), here: () => T().path });
  setNavSource({ hash: () => T().path, setActive: (p) => { active.value = p; } });
  setBookmarkEntries(() => user.bookmarks.map((b) => ({ label: b.name, g: b.g, run: () => { goView('files'); reach(b.path); } })));

  return {
    active, panels, openTree, visited, marks, clip, P, T, other, entries, volume, loaded, waiting, sel, cursorEntry, enter, go, reach, open, transfer,
    viewOf: viewOfTab, setView, tileOf, setZoom, groupOf, setGroup,
  };
});
