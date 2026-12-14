// Shortcuts in the sidebar, and links to a folder that open it for whoever has the rights. Every change goes to the
// server right away, so the shortcuts follow the person to the next device.
import { api } from '@/api/client';
import type { Bookmark } from '@/api/types';
import { rootName } from '@/core/host';
import { toast } from '@/core/toast';
import { t } from '@/i18n';
import { useListing } from '@/stores/listing';
import { useUser } from '@/stores/user';
import { houseName } from '@/ui/house/name';
import { made } from '@/ui/house/scenes';
import { copyText } from '@/ui/kit';
import { inArchive, split } from './paths';

export const saveBookmarks = () => api.saveBookmarks(useUser().bookmarks).catch(() => toast(t('side.notSaved'), 'warn'));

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
  saveBookmarks();
  toast(fresh.length === 1 ? t('side.bookmarkAdded', { name: fresh[0]!.name }) : t('side.bookmarksAdded'));
}

export function pin(name: string, path: string, g: string) {
  const user = useUser();
  if (user.bookmarks.some((b) => b.path === path)) return toast(t('side.bookmarkExists'), 'warn');
  user.bookmarks.push({ name, path, g });
  saveBookmarks();
  toast(t('side.bookmarkAdded', { name }));
}

export function unpin(b: Bookmark) {
  const user = useUser(), i = user.bookmarks.indexOf(b);
  user.bookmarks.splice(i, 1);
  saveBookmarks();
  toast(t('side.unpinned', { name: b.name }), 'ok', { label: t('core.undo'), run: () => { user.bookmarks.splice(i, 0, b); saveBookmarks(); } });
}

export function moveBookmark(b: Bookmark, d: number) {
  const user = useUser(), i = user.bookmarks.indexOf(b), to = i + d;
  if (to < 0 || to >= user.bookmarks.length) return;
  user.bookmarks.splice(to, 0, user.bookmarks.splice(i, 1)[0]!);
  saveBookmarks();
}

export function renameBookmark(b: Bookmark) {
  const user = useUser();
  houseName({
    head: t('side.renameHead'), sub: t('side.renameSub', { path: b.path }), value: b.name, old: b.name, verb: t('side.rename'), g: 'IconPencil',
    art: (taken) => made('bookmark', taken), takenText: t('side.nameTaken'),
    taken: (name) => user.bookmarks.some((o) => o !== b && o.name === name),
    run: (name) => {
      b.name = name;
      saveBookmarks();
    },
  });
}

export function copyInternalLink(path: string) {
  const url = location.href.split('#')[0] + '#' + encodeURI(path);
  void copyText(url, t('files.linkCopied'));
}
