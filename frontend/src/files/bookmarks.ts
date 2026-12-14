// Shortcuts in the sidebar, and links to a folder that open it for whoever has the rights. Every change goes to the
// server right away, so the shortcuts follow the person to the next device.
import { api } from '@/api/client';
import type { Bookmark } from '@/api/types';
import { rootName } from '@/core/host';
import { toast } from '@/core/toast';
import { t } from '@/i18n';
import { useListing } from '@/stores/listing';
import { useUser } from '@/stores/user';
import { copyText } from '@/ui/kit';
import { inArchive, split } from './paths';

const save = () => api.saveBookmarks(useUser().bookmarks).catch(() => toast(t('side.notSaved'), 'warn'));

function shortcut(path: string): Bookmark {
  const label = useListing().placeLabel(path);
  const g = label ? (path === '/boot' ? 'IconFlash' : path === '/remotes' ? 'IconCloud' : 'IconZFS') : 'IconFolder';
  return { name: label || split(path).pop() || rootName(), path, g };
}

export function addBookmark(path: string) {
  if (inArchive(path)) return toast(t('side.archiveNoBookmark'), 'warn');
  const b = shortcut(path);
  pin(b.name, b.path, b.g);
}

// Folders dropped on the shortcuts go in at the place of the drop, and the ones already there stay where they are.
export function pinFolders(paths: string[], at: number) {
  const user = useUser();
  const fresh = paths.filter((p) => !inArchive(p) && !user.bookmarks.some((b) => b.path === p)).map(shortcut);
  if (!fresh.length) return toast(t(paths.every(inArchive) ? 'side.archiveNoBookmark' : 'side.bookmarkExists'), 'warn');
  user.bookmarks.splice(at, 0, ...fresh);
  save();
  toast(fresh.length === 1 ? t('side.bookmarkAdded', { name: fresh[0]!.name }) : t('side.bookmarksAdded'));
}

export function pin(name: string, path: string, g: string) {
  const user = useUser();
  if (user.bookmarks.some((b) => b.path === path)) return toast(t('side.bookmarkExists'), 'warn');
  user.bookmarks.push({ name, path, g });
  save();
  toast(t('side.bookmarkAdded', { name }));
}

export function unpin(b: Bookmark) {
  const user = useUser(), i = user.bookmarks.indexOf(b);
  user.bookmarks.splice(i, 1);
  save();
  toast(t('side.unpinned', { name: b.name }), 'ok', { label: t('core.undo'), run: () => { user.bookmarks.splice(i, 0, b); save(); } });
}

export function moveBookmark(b: Bookmark, d: number) {
  const user = useUser(), i = user.bookmarks.indexOf(b), to = i + d;
  if (to < 0 || to >= user.bookmarks.length) return;
  user.bookmarks.splice(to, 0, user.bookmarks.splice(i, 1)[0]!);
  save();
}

// The shortcut at from goes in before the one that stands at to.
export function placeBookmark(from: number, to: number) {
  const list = useUser().bookmarks, at = to > from ? to - 1 : to;
  if (at === from) return;
  list.splice(at, 0, list.splice(from, 1)[0]!);
  save();
}

export function renameBookmark(b: Bookmark, name: string) {
  b.name = name;
  save();
}

export function copyInternalLink(path: string) {
  const url = location.href.split('#')[0] + '#' + encodeURI(path);
  void copyText(url, t('files.linkCopied'));
}
