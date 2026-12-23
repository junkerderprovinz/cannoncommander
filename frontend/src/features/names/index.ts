// Neuer Ordner (F7), Neue Datei (Umschalt+F4) and Umbenennen (F2). The server keeps each as an undo step, so Strg+Z
// takes it back without a toast asking first.
import { ops } from '@/api/ops';
import { action, actions, run } from '@/core/actions';
import { toast } from '@/core/toast';
import { cancelBtn, win } from '@/core/windows';
import { isDrive, panelPlace, renameDrive } from '@/files/driveNames';
import { onInlineSave, startInline } from '@/files/inline';
import { join } from '@/files/paths';
import { plural, t, tl } from '@/i18n';
import { useListing } from '@/stores/listing';
import { usePanels } from '@/stores/panels';
import { useJobs } from '@/stores/jobs';
import { jobError } from '@/features/jobs/label';
import { undoAct } from '@/features/undo/act';
import { usersOf } from '@/features/usedby/usedby';
import { freeName, namesIn, reveal } from '@/ui/tools';
import HouseBody from '@/ui/house/HouseBody.vue';
import { houseName } from '@/ui/house/name';
import { made, type Named, scene } from '@/ui/house/scenes';

// A duplicate sits next to its original under a free "Kopie" name, as on a Mac.
export function copyName(name: string, taken: Set<string>, word: string) {
  const dot = name.lastIndexOf('.'), end = dot > 0 ? name.slice(dot) : '';
  const stem = (dot > 0 ? name.slice(0, dot) : name).replace(new RegExp(` ${word}( \\d+)?$`), '');
  for (let n = 1; ; n++) {
    const c = `${stem} ${word}${n > 1 ? ' ' + n : ''}${end}`;
    if (!taken.has(c)) return c;
  }
}

// After a rename the cursor follows the entry to its new place in the list.
async function follow(folder: string, panel: number, name: string) {
  const F = usePanels();
  await useListing().load(folder).catch(() => null);
  const idx = F.entries(panel).findIndex((e) => e.name === name);
  if (idx >= 0 && F.T(panel).path === folder) F.T(panel).cursor = idx;
}

// A container or VM that uses the entry loses it under the old name, so a rename of one in use asks once first. It
// answers whether the entry was renamed.
async function renameUsed(folder: string, from: string, to: string) {
  const users = await usersOf([join(folder, from)]);
  const go = !users.length || await new Promise<boolean>((resolve) => {
    win({
      title: t('names.rename'), house: 'scene', body: HouseBody,
      props: { head: t('names.renameAnyway', { name: from }), art: scene('unsaved'), users },
      foot: [cancelBtn(), { label: t('names.rename'), g: 'IconPencil', primary: true, run: () => { resolve(true); } }],
      onClose: () => resolve(false),
    });
  });
  if (go) await ops.rename(join(folder, from), to);
  return go;
}

// A name the row cannot take throws, so the field stays open and says why. The mark goes along with the entry.
async function renameInline(folder: string, from: string, to: string, panel: number) {
  if (useListing().lists.get(folder)?.items.some((k) => k.name === to)) throw new Error(t('names.taken'));
  if (!(await renameUsed(folder, from, to))) return;
  const tab = usePanels().T(panel);
  if (tab.path === folder && tab.marked.delete(from)) tab.marked.add(to);
  await follow(folder, panel, to);
}

// The row shows the field only where the entry is drawn as a row of its own, not in the column view.
const drawnRow = (panel: number, idx: number) => !!document.querySelector(`.panel[data-panel="${panel}"] .list:not(.view-columns) > .row[data-idx="${idx}"] .t`);

function nameWindow(pic: Named, title: string, value: string, verb: string, glyph: string, stem: boolean, apply: (name: string) => Promise<unknown>, old?: string, hint?: string, field?: string) {
  const F = usePanels(), listing = useListing(), folder = F.T().path, panel = F.active;
  houseName({
    head: title, sub: hint, value, old, stem, field, verb, g: glyph, takenText: t('names.taken'),
    art: (taken) => made(pic, taken, !stem),
    taken: (name) => !!listing.lists.get(folder)?.items.some((k) => k.name === name),
    run: (name) => {
      if (name === old) return;
      apply(name).then(() => follow(folder, panel, name), (e) => toast(e.message, 'warn'));
    },
  });
}

export default function setup() {
  const F = usePanels();
  onInlineSave(renameInline);
  const here = () => F.T().path;

  action('newFolder', { label: tl('names.newFolder'), g: 'IconFolderAdd', key: 'F7', needs: 'writable', run: () => {
    const folder = here();
    nameWindow('newfolder', t('names.newFolder'), t('names.newFolder'), t('names.create'), 'IconFolderAdd', false, (name) => ops.mkdir(join(folder, name)));
  } });
  // The editor brings its own Neue Datei, which opens the file right away; this one only makes it.
  if (!actions.newFile) {
    action('newFile', { label: tl('names.newFile'), g: 'IconFileText', key: 'Shift+F4', needs: 'writable', run: () => {
      const folder = here();
      nameWindow('newfile', t('names.newFile'), t('names.newFileName'), t('names.create'), 'IconFileText', true, (name) => ops.touch(join(folder, name)));
    } });
  }
  action('folderWithSel', { label: tl('names.folderWithSel'), g: 'IconFolderAdd', key: 'Shift+F7', needs: ['sel', 'writable'], run: () => {
    const folder = here(), picked = F.sel().filter((k) => !k.at || k.at === folder);
    if (!picked.length) return toast(t('names.onlyHere'), 'warn');
    const hint = plural(picked.length, 'names.goIn');
    return nameWindow('withsel', t('names.folderWithSel'), freeName(namesIn(folder), t('names.newFolder')), t('names.create'), 'IconFolderAdd', false, async (name) => {
      const box = join(folder, name);
      F.T().marked = new Set();
      const job = await useJobs().start({ kind: 'move', params: { sources: picked.map((k) => join(folder, k.name)), dest: box, rule: 'skip', newFolder: true } });
      useJobs().whenDone(job, (done) => {
        if (done.state !== 'done') return toast(jobError(done) || t('names.notMoved'), 'fault');
        void reveal(box);
        const what = plural(picked.length, 'names.objects');
        toast(t('names.folderMade', { name, what }), 'ok', done.undo ? undoAct(done.undo) : undefined);
      });
    }, undefined, hint, 'fws-name');
  } });

  action('duplicate', { label: tl('names.duplicate'), g: 'IconCopy', key: 'Ctrl+d', needs: ['sel', 'writable'], run: async () => {
    const folder = here(), sel = F.sel(), taken = namesIn(folder);
    const names = sel.map((k) => { const n = copyName(k.name, taken, t('names.copyWord')); taken.add(n); return n; });
    F.T().marked = new Set();
    try {
      const job = await useJobs().start({ kind: 'copy', params: { sources: sel.map((k) => join(folder, k.name)), dest: folder, names, rule: 'skip' } });
      useJobs().whenDone(job, (done) => {
        if (done.state !== 'done') return toast(jobError(done) || t('names.notCopied'), 'fault');
        const one = names.length === 1 ? names[0]! : '';
        void reveal(join(folder, one || names[0]!));
        toast(one ? t('names.made', { name: one }) : plural(names.length, 'names.copies'), 'ok', done.undo ? undoAct(done.undo) : undefined);
      });
    } catch (e) { toast((e as Error).message, 'warn'); }
  } });

  action('rename', { label: tl('names.rename'), g: 'IconPencil', key: 'F2', needs: ['sel', 'writable'], run: () => {
    const sel = F.sel();
    if (sel.length > 1 && actions.multiRename) return run('multiRename');
    const k = sel[0]!, folder = k.at || here(), idx = F.entries().indexOf(k);
    if (isDrive(join(folder, k.name))) return renameDrive(join(folder, k.name), panelPlace(F.active));
    if (drawnRow(F.active, idx)) return startInline(F.active, folder, k.name);
    return nameWindow('rename', t('names.rename'), k.name, t('names.rename'), 'IconPencil', !k.dir, (name) => renameUsed(folder, k.name, name), k.name);
  } });
}
