// Deleting into the trash or for good, and restoring or purging what waits in it. Every one of these runs as a job;
// its toast comes once the job is through, and a delete shows its job in a window until that goes to the background.
import { reactive, watch } from 'vue';
import { type Job, type JobItem, ops, type TrashItem } from '@/api/ops';
import { fmtSize } from '@/core/format';
import { host, windowsPaths } from '@/core/host';
import { prefs } from '@/core/prefs';
import { toast } from '@/core/toast';
import { cancelBtn, win, type WinEntry } from '@/core/windows';
import type { Entry } from '@/files/entries';
import { nativePath } from '@/files/paths';
import { plural, t } from '@/i18n';
import { answeredBy, elevationAnswers } from '@/features/elevate/answers';
import { followJob, inWindow, jobWindow } from '@/features/jobs/follow';
import { objects } from '@/features/jobs/label';
import { pathOf } from '@/features/transfer/paths';
import { undoAct } from '@/features/undo/act';
import { useJobs } from '@/stores/jobs';
import { usePanels } from '@/stores/panels';
import { useTrash } from '@/stores/trash';
import { houseAsk } from '@/ui/house/ask';
import { scene } from '@/ui/house/scenes';
import DeleteBody from './DeleteBody.vue';

const failed = (j: Job) => toast(t('trash.failed', { error: j.error || j.state }), 'fault');

function whenThrough(job: Job, ok: (j: Job) => void, fail: (j: Job) => unknown = failed) {
  useJobs().whenDone(job, (j) => (j.state === 'done' ? ok(j) : j.state === 'failed' ? fail(j) : undefined));
}

// The trash of Windows or of the Linux desktop, in the desktop app.
export const binName = () => t(host.os === 'windows' ? 'trash.binWindows' : 'trash.binSystem');

async function failedUnlessElevation(j: Job) {
  if (!(await elevationAnswers(j))) failed(j);
}

// A drive without a trash, such as a network drive, gets the question the Explorer asks: delete for good instead?
async function trashFailed(j: Job, after?: () => void) {
  const items = (await ops.job(j.id).catch(() => null))?.items ?? [];
  const homeless = items.filter((i) => i.errorCode === 'noSystemTrash');
  if (!homeless.length) {
    if (!answeredBy(j, items) && !inWindow(j)) failed(j);
    return;
  }
  const what = homeless.length === 1 ? homeless[0]!.name || homeless[0]!.path : objects(homeless.length);
  houseAsk({
    art: scene('nobin'), head: t('trash.noBinTitle'), sub: t('trash.noBinText', { what }),
    verb: t('trash.forever'), g: 'IconTrash', sure: t('core.sureDelete'),
    run: () => { void removeForGood(homeless.map((i) => i.path), what, after); },
  });
}

async function removeForGood(paths: string[], what: string, after?: () => void) {
  try {
    const job = await useJobs().start({ kind: 'delete', params: { paths } });
    followJob(jobWindow(t('trash.delete')), job);
    whenThrough(job, (j) => {
      after?.();
      if (!inWindow(j)) toast(t('trash.deleted', { what }), 'ok');
    }, (j) => inWindow(j) || failed(j));
  } catch (e) {
    toast((e as Error).message, 'warn');
  }
}

// Deletes items of the folder at path, or of their own folder for hits from deeper down; after() redraws a window
// that listed them.
export function deleteItems(sel: Entry[], path: string, { forever = false, after }: { forever?: boolean; after?: () => void } = {}) {
  const { days, system } = useTrash();
  // The confirm window shows the job it started; a delete that asks nothing first opens one for it.
  const doIt = async (toTrash: boolean, w?: WinEntry) => {
    const what = sel.length === 1 ? sel[0]!.name : objects(sel.length);
    try {
      const job = await useJobs().start({ kind: toTrash ? 'trash' : 'delete', params: { paths: sel.map((k) => pathOf(k, path)) } });
      usePanels().T().marked = new Set();
      followJob(w ?? jobWindow(t('trash.delete')), job, path);
      whenThrough(job, (j) => {
        after?.();
        if (!inWindow(j)) toast(toTrash ? t('trash.inTrash', { what }) : t('trash.deleted', { what }), 'ok', toTrash && j.undo ? undoAct(j.undo) : undefined);
      }, (j) => trashFailed(j, after));
    } catch (e) {
      w?.close();
      toast((e as Error).message, 'warn');
    }
  };
  const trash = !forever && prefs.trash !== false;
  if (!prefs.confirmDelete && !forever) {
    void doIt(trash);
    return;
  }
  const st = reactive({ trash });
  const primary = () => ({ label: st.trash ? t('trash.toTrash') : t('trash.forever'), g: 'IconTrash', primary: true, run: () => {
    stop();
    void doIt(st.trash, w);
    return false;
  } });
  const w = win({
    title: t('trash.delete'), cls: st.trash ? 'xwin' : 'xwin forever', body: DeleteBody, props: { items: sel, days, st, bin: system ? binName() : undefined }, foot: [cancelBtn(), primary()],
    onClose: () => stop(),
  });
  const stop = watch(() => st.trash, () => {
    w.cls = st.trash ? 'xwin' : 'xwin forever';
    w.foot = w.foot.map((f) => (f.primary ? primary() : f));
  });
}

const sizeOf = (list: TrashItem[]) => list.reduce((a, e) => a + (e.size || 0), 0);

export async function restore(list: TrashItem[], done?: () => void) {
  if (!list.length) return;
  const what = list.length === 1 ? list[0]!.name : objects(list.length);
  const from = [...new Set(list.map((e) => e.from))];
  try {
    const job = await useTrash().restore(list);
    done?.();
    whenThrough(job, () => toast(from.length === 1 ? t('trash.restoredTo', { what, from: nativePath(from[0]!, windowsPaths()) }) : t('trash.restored', { what }), 'ok',
      from.length === 1 ? { label: t('trash.go'), run: () => { usePanels().go(from[0]!); } } : undefined), (j) => failedUnlessElevation(j));
  } catch (e) {
    toast((e as Error).message, 'warn');
  }
}

export function purge(list: TrashItem[], all = false, done?: () => void) {
  if (!list.length) return;
  const size = sizeOf(list), what = objects(list.length);
  // Emptying the trash of the system takes what other programs put there too, so the window says so.
  const whole = all && useTrash().system ? plural(list.length, 'trash.emptySystem', { bin: binName() }) : undefined;
  houseAsk({
    art: scene('purge'), head: all ? t('trash.emptyAsk') : t('trash.purgeAsk', { what }),
    sub: [whole ?? `${what}, ${fmtSize(size) || '0 B'}.`, t('trash.gone')].join(' '),
    verb: all ? t('trash.empty') : t('trash.purge'), g: all ? 'IconEmpty' : 'IconTrash', sure: t(all ? 'core.sureEmpty' : 'core.sureDelete'),
    run: () => {
      const trash = useTrash();
      (all ? trash.empty() : trash.purge(list)).then((job) => {
        done?.();
        whenThrough(job, () => toast(t('trash.purged', { what, size: fmtSize(size) || '0 B' })));
      }, (e) => toast(e.message, 'warn'));
    },
  });
}
