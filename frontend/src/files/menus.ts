// The file view's context menus. Ids no feature has registered yet drop out of the menu on their own.
import { run } from '@/core/actions';
import { menu, type MenuEntry, type MenuItem } from '@/core/menu';
import { prefs } from '@/core/prefs';
import { t } from '@/i18n';
import { newTab, usePanels } from '@/stores/panels';
import { useUser } from '@/stores/user';
import { addBookmark, copyInternalLink, unpin } from './bookmarks';
import { COLUMN_GROUPS, COLUMNS, columnLabel, Columns } from './columns';
import { isDrive, panelPlace, renameDrive } from './driveNames';
import { inArchive, join } from './paths';
import { ratingItems } from './rating';

// A drive is offered for renaming only where its name can be typed, at the place given.
export function folderItems(path: string, at = ''): MenuItem[] {
  const F = usePanels(), pinned = useUser().bookmarks.find((b) => b.path === path);
  return [
    { id: 'folderOpen', label: t('ctx.open'), g: 'IconFolderOpen', run: () => F.go(path) },
    { id: 'folderLink', label: t('ctx.internalLink'), g: 'IconLink', run: () => copyInternalLink(path) },
    { id: 'folderOther', label: t('ctx.openOther'), g: 'IconPaneSend', run: () => { prefs.dual = true; F.go(path, F.other()); } },
    { id: 'folderTab', label: t('ctx.openTab'), g: 'IconAdd', run: () => { const p = F.P(); p.tabs.push(newTab(path)); p.cur = p.tabs.length - 1; } },
    pinned ? { label: t('side.unpin'), g: 'IconUnlink', run: () => unpin(pinned) } : { id: 'folderBookmark', label: t('ctx.addBookmark'), g: 'IconStar', run: () => addBookmark(path) },
    ...(at && isDrive(path) ? [{ id: 'driveRename', label: t('drives.rename'), g: 'IconPencil', run: () => renameDrive(path, at) }] : []),
  ];
}

type RowExtra = (sel: ReturnType<ReturnType<typeof usePanels>['sel']>, path: string) => MenuEntry[];
// Features add their own rows for the selection here, such as colours and tags, after sharing.
const rowExtras: RowExtra[] = [];
export const addRowMenuItems = (fn: RowExtra) => rowExtras.push(fn);
// Rows that open files another way stand below Ansehen and Bearbeiten, where Explorer keeps Öffnen mit.
const openExtras: RowExtra[] = [];
export const addOpenMenuItems = (fn: RowExtra) => openExtras.push(fn);

// A feature may reshape a menu before it opens, such as the settings that pick which rows show with or without Shift.
export type MenuShaper = (kind: 'row' | 'list', items: MenuEntry[], at: { x: number; y: number; shift: boolean }) => MenuEntry[];
const shapers: MenuShaper[] = [];
export const shapeMenus = (fn: MenuShaper) => shapers.push(fn);
function open(kind: 'row' | 'list', items: MenuEntry[], at: { x: number; y: number; shift: boolean }) {
  menu(at.x, at.y, shapers.reduce((list, fn) => fn(kind, list, at), items));
}

export function rowMenu(x: number, y: number, shift = false) {
  const F = usePanels();
  const tab = F.T(), sel = F.sel(), file = sel.find((k) => !k.dir);
  const oneFolder = sel.length === 1 && sel[0]!.dir && !sel[0]!.up && !inArchive(tab.path);
  // A folder's internal link is copied like its path, so it stands beside Pfad kopieren.
  const folder = oneFolder ? folderItems(join(tab.path, sel[0]!.name), panelPlace(F.active)) : [];
  const items: MenuEntry[] = [
    ...(oneFolder ? folder.filter((it) => it.id !== 'folderLink') : ['view', 'edit', ...openExtras.flatMap((fn) => fn(sel, tab.path))]), '-',
    'clipCut', 'clipCopy', 'copy', 'move', 'rename', 'copyPath', ...folder.filter((it) => it.id === 'folderLink'), '-',
    'share', 'collect', 'download', 'pack', ...(file?.archive || sel[0]?.kind === 'arch' ? ['unpack', 'testArchive'] : []), 'checksum',
    ...(sel.length === 2 && sel.every((k) => !k.dir) ? ['diff'] : []), 'symlink', 'hardlink', 'createShortcut', '-',
    ...rowExtras.flatMap((fn) => fn(sel, tab.path)), ...ratingItems(sel, tab.path), '-', 'fixPerms', '-', 'delete', '-', 'props',
  ];
  open('row', items, { x, y, shift });
}

// Features add their own rows for the folder itself here, after the ones that make something new in it.
const listExtras: ((path: string) => MenuEntry[])[] = [];
export const addListMenuItems = (fn: (typeof listExtras)[number]) => listExtras.push(fn);

export const listMenu = (x: number, y: number, shift = false) => open('list', [
  'newFolder', 'newFile', 'upload', 'clipPaste', ...listExtras.flatMap((fn) => fn(usePanels().T().path)), '-', 'selectAll', 'selectPattern', '-', 'refresh', 'fixPerms', 'terminal', '-', 'props',
], { x, y, shift });

export const tabMenu = (x: number, y: number) => menu(x, y, ['newTab', 'dupTab', 'lockTab', '-', 'closeTab', 'closeOtherTabs']);

export function columnMenu(x: number, y: number) {
  const path = usePanels().T().path;
  menu(x, y, [
    ...COLUMN_GROUPS.map(([gr, g]) => ({
      label: t(`columnGroups.${gr}`), g,
      sub: COLUMNS.filter((c) => c.group === gr && !c.fixed).map((c) => ({ label: columnLabel(c.id), checked: () => Columns.shown(path).includes(c.id), run: () => Columns.toggle(path, c.id) })),
    })),
    '-',
    { label: t('ctx.chooseColumns'), g: 'IconSliders', run: () => run('columns') },
    { label: t('ctx.applyColumnsToTree'), g: 'IconFolder', run: () => Columns.forTree(path) },
    { label: t('ctx.applyColumnsToAll'), g: 'IconApply', run: () => Columns.forAll(path) },
    { label: t('ctx.resetFolderColumns'), g: 'IconUndo', disabled: !Columns.own(path), run: () => Columns.inherit(path) },
    { label: t('ctx.resetColumns'), g: 'IconRefresh', run: () => Columns.reset() },
  ]);
}
