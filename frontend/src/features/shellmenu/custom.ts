// The person's own shape of the app's context menus: when each row shows, and rows moved within their group. Rows
// that never show are kept in menuHidden as menu:id, such as row:copy, rows that differ from their usual always or
// Shift in menuWhen, and the order as every id of a menu in the order its groups show.
import { actions, labelOf } from '@/core/actions';
import { host } from '@/core/host';
import type { MenuEntry } from '@/core/menu';
import { prefs, setPref } from '@/core/prefs';
import { t } from '@/i18n';

export type MenuKind = 'row' | 'list';
export type When = 'always' | 'shift' | 'never';

// The rows each menu can show, in its groups and in the order it shows them. A row a feature adds without an id here
// keeps its place and always shows.
export const CATALOGUE: Record<MenuKind, string[][]> = {
  row: [
    ['folderOpen', 'folderOther', 'folderTab', 'folderBookmark', 'driveRename', 'view', 'edit', 'editBuiltIn', 'openWith', 'launch', 'runAs', 'startMenu'],
    ['clipCut', 'clipCopy', 'copy', 'move', 'rename', 'copyPath', 'folderLink'],
    ['share', 'collect', 'download', 'pack', 'unpack', 'testArchive', 'checksum', 'diff', 'symlink', 'hardlink', 'createShortcut'],
    ['labelColour', 'labelTags', 'rating', 'cloudKeep', 'cloudFree', 'eject'],
    ['fixPerms'],
    ['delete'],
    ['moreOptions'],
    ['props'],
  ],
  list: [
    ['newMenu', 'newFolder', 'newFile', 'upload', 'clipPaste'],
    ['selectAll', 'selectPattern'],
    ['refresh', 'fixPerms', 'terminal'],
    ['moreOptions'],
    ['props'],
  ],
};

// The rows a plain right click leaves out and Shift adds.
const EXTENDED: Record<MenuKind, string[]> = {
  row: [
    'folderBookmark', 'driveRename', 'editBuiltIn', 'runAs', 'copy', 'move', 'folderLink', 'collect', 'download',
    'testArchive', 'checksum', 'diff', 'symlink', 'hardlink', 'cloudKeep', 'cloudFree', 'eject', 'fixPerms',
  ],
  list: ['newFile', 'selectPattern', 'fixPerms', 'terminal'],
};

// Rows that are no action of their own, by the text and glyph the menu gives them.
const ROWS: Record<string, { label: () => string; g: string; desktop?: boolean }> = {
  folderOpen: { label: () => t('ctx.open'), g: 'IconFolderOpen' },
  folderLink: { label: () => t('ctx.internalLink'), g: 'IconLink' },
  folderOther: { label: () => t('ctx.openOther'), g: 'IconPaneSend' },
  folderTab: { label: () => t('ctx.openTab'), g: 'IconAdd' },
  folderBookmark: { label: () => t('ctx.addBookmark'), g: 'IconStar' },
  driveRename: { label: () => t('drives.rename'), g: 'IconPencil', desktop: true },
  openWith: { label: () => t('openwith.menu'), g: 'IconExternalLink', desktop: true },
  runAs: { label: () => t('shellmenu.runAs'), g: 'IconShieldOn', desktop: true },
  startMenu: { label: () => t('shellmenu.startAdd'), g: 'IconApp', desktop: true },
  labelColour: { label: () => t('labels.colour'), g: 'IconTabLook' },
  labelTags: { label: () => t('labels.tags'), g: 'IconHash' },
  rating: { label: () => t('rating.menu'), g: 'IconStar' },
  cloudKeep: { label: () => t('filesystem.keep'), g: 'IconPin', desktop: true },
  cloudFree: { label: () => t('filesystem.free'), g: 'IconCloud', desktop: true },
  eject: { label: () => t('places.eject'), g: 'IconEject', desktop: true },
  moreOptions: { label: () => t('shellmenu.more'), g: 'IconMore', desktop: true },
};

export interface CatalogueRow { id: string; label: string; g: string }

// rowOf names a row for the settings, or null for one this app does not show here.
export function rowOf(id: string): CatalogueRow | null {
  const own = ROWS[id];
  if (own) return own.desktop && !host.desktop ? null : { id, label: own.label(), g: own.g };
  // An action that only shows at times, such as Einfügen with something on the clipboard, is listed all the same.
  const a = actions[id];
  return a ? { id, label: labelOf(a), g: a.g ?? 'IconFile' } : null;
}

export const idOf = (it: MenuEntry) => (typeof it === 'string' ? (it === '-' ? '' : it) : 'head' in it ? '' : it.id ?? '');

const hiddenList = () => (Array.isArray(prefs.menuHidden) ? (prefs.menuHidden as string[]) : []);
const whens = () => (prefs.menuWhen && typeof prefs.menuWhen === 'object' ? (prefs.menuWhen as Record<string, When>) : {});
const orders = () => (prefs.menuOrder && typeof prefs.menuOrder === 'object' ? (prefs.menuOrder as Partial<Record<MenuKind, string[]>>) : {});

const usual = (kind: MenuKind, id: string): When => (EXTENDED[kind].includes(id) ? 'shift' : 'always');

export function whenOf(kind: MenuKind, id: string): When {
  const key = `${kind}:${id}`;
  return hiddenList().includes(key) ? 'never' : whens()[key] ?? usual(kind, id);
}

function shows(kind: MenuKind, id: string, shift: boolean) {
  const when = whenOf(kind, id);
  return when === 'always' || (shift && when === 'shift');
}

export function setWhen(kind: MenuKind, id: string, when: When) {
  const key = `${kind}:${id}`;
  setPref('menuHidden', when === 'never' ? [...new Set([...hiddenList(), key])] : hiddenList().filter((k) => k !== key));
  const { [key]: _, ...rest } = whens();
  setPref('menuWhen', when === 'never' || when === usual(kind, id) ? rest : { ...rest, [key]: when });
}

export const orderOf = (kind: MenuKind) => orders()[kind] ?? [];

// reorder puts the rows of list that order names into the order it gives them, each into a place one of them held,
// so the rows it does not name stay where they are.
export function reorder<T>(list: T[], order: string[], id: (it: T) => string): T[] {
  const rank = (it: T) => order.indexOf(id(it));
  const slots = list.flatMap((it, i) => (rank(it) >= 0 ? [i] : []));
  const moved = slots.map((i) => list[i]!).sort((a, b) => rank(a) - rank(b));
  const out = [...list];
  slots.forEach((slot, n) => { out[slot] = moved[n]!; });
  return out;
}

// groups is the menu's catalogue as the person ordered it.
export const groups = (kind: MenuKind, order = orderOf(kind)) => CATALOGUE[kind].map((g) => reorder(g, order, (id) => id));

// move swaps a row with its neighbour in its group, by step -1 up or 1 down, and keeps the whole menu's new order.
export function move(kind: MenuKind, id: string, step: -1 | 1) {
  const now = groups(kind);
  const g = now.find((list) => list.includes(id));
  if (!g) return;
  const i = g.indexOf(id), j = i + step;
  if (j < 0 || j >= g.length) return;
  [g[i], g[j]] = [g[j]!, g[i]!];
  setPref('menuOrder', { ...orders(), [kind]: now.flat() });
}

const ofKind = (kind: MenuKind, key: string) => key.startsWith(kind + ':');

export function resetMenu(kind: MenuKind) {
  setPref('menuHidden', hiddenList().filter((k) => !ofKind(kind, k)));
  setPref('menuWhen', Object.fromEntries(Object.entries(whens()).filter(([k]) => !ofKind(kind, k))));
  const { [kind]: _, ...rest } = orders();
  setPref('menuOrder', rest);
}

export const customised = (kind: MenuKind) => orderOf(kind).length > 0 || [...hiddenList(), ...Object.keys(whens())].some((k) => ofKind(kind, k));

// shape gives a menu the person's shape: the rows that show without Shift or with it, moved rows in their places, and
// no separator left over at an end or next to another.
export function shape(kind: MenuKind, items: MenuEntry[], shift = false, hidden = (id: string) => !shows(kind, id, shift), order = groups(kind).flat()): MenuEntry[] {
  const parts: MenuEntry[][] = [[]];
  for (const it of items) {
    if (it === '-') parts.push([]);
    else parts.at(-1)!.push(it);
  }
  const out: MenuEntry[] = [];
  for (const part of parts) {
    const kept = reorder(part.filter((it) => !idOf(it) || !hidden(idOf(it))), order, idOf);
    if (!kept.length) continue;
    if (out.length) out.push('-');
    out.push(...kept);
  }
  return out;
}
