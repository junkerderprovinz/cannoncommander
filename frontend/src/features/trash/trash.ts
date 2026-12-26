// Deleting into the trash or for good, and restoring or purging what waits in it. Every one of these runs as a job;
// its toast comes once the job is through, and a delete shows its job in a window until that goes to the background.
import { reactive } from 'vue';
import { type Job, type JobItem, ops, type TrashItem } from '@/api/ops';
import type { PathUser } from '@/api/usedby';
import { fmtSize } from '@/core/format';
import { host, windowsPaths } from '@/core/host';
import { prefs } from '@/core/prefs';
import { toast } from '@/core/toast';
import { cancelBtn, win, type WinEntry } from '@/core/windows';
import type { Entry } from '@/files/entries';
import { nativePath, parent } from '@/files/paths';
import { plural, t } from '@/i18n';
import { answeredBy, elevationAnswers } from '@/features/elevate/answers';
import { followJob, inWindow, jobWindow } from '@/features/jobs/follow';
import { objects, placeName } from '@/features/jobs/label';
import { pathOf } from '@/features/transfer/paths';
import { undoAct } from '@/features/undo/act';
import { usersOf } from '@/features/usedby/usedby';
import { useJobs } from '@/stores/jobs';
import { usePanels } from '@/stores/panels';
import { useTrash } from '@/stores/trash';
import { houseAsk } from '@/ui/house/ask';
import HouseBody, { type Route } from '@/ui/house/HouseBody.vue';
import { end, pile, scene } from '@/ui/house/scenes';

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

// Where a delete goes: into the trash, or into nothing for one that cannot be taken back.
function way(from: string, start: string, toTrash: boolean): Route {
  const bin = useTrash().system ? binName() : t('trash.title');
  return { from: start, to: end(toTrash ? 'bin' : 'void'), fromLabel: placeName(from), toLabel: toTrash ? bin : t('trash.void') };
}

async function removeForGood(paths: string[], what: string, after?: () => void) {
  try {
    const job = await useJobs().start({ kind: 'delete', params: { paths } });
    followJob(jobWindow(t('trash.delete')), job, way(parent(paths[0]!), end(paths.length > 1 ? 'sheets' : 'sheet', paths.length), false));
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
  const what = sel.length === 1 ? sel[0]!.name : objects(sel.length);
  const start = pile(sel), paths = sel.map((k) => pathOf(k, path));
  // The confirm window shows the job it started; a delete that asks nothing first opens one for it.
  const doIt = async (toTrash: boolean, w?: WinEntry) => {
    try {
      const job = await useJobs().start({ kind: toTrash ? 'trash' : 'delete', params: { paths } });
      usePanels().T().marked = new Set();
      followJob(w ?? jobWindow(t('trash.delete')), job, way(path, start, toTrash));
      whenThrough(job, (j) => {
        after?.();
        if (!inWindow(j)) toast(toTrash ? t('trash.inTrash', { what }) : t('trash.deleted', { what }), 'ok', toTrash && j.undo ? undoAct(j.undo) : undefined);
      }, (j) => trashFailed(j, after));
    } catch (e) {
      w?.close();
      toast((e as Error).message, 'warn');
    }
  };
  const bin = prefs.trash !== false, trash = bin && !forever;
  // Even a delete that asks nothing first asks when a container or VM uses all of what it takes away.
  if (!prefs.confirmDelete && !forever) {
    void usersOf(paths).then((users) => (users.some((u) => u.holds) ? confirm(users) : doIt(trash)));
    return;
  }
  confirm();

  function confirm(users?: PathUser[]) {
    const size = fmtSize(sel.reduce((a, k) => a + (k.size || 0), 0)) || '0 B';
    const ask = reactive<Record<string, unknown>>({});
    const show = (toTrash: boolean) => Object.assign(ask, {
      head: toTrash ? t('trash.trashAsk', { what }) : t('trash.purgeAsk', { what }),
      sub: !toTrash ? t('trash.whereGone', { size }) : system ? t('trash.whereSystem', { size, bin: binName() }) : t('trash.whereTrash', { size, days }),
      route: way(path, start, toTrash),
    });
    show(trash);
    const go = (toTrash: boolean) => () => {
      show(toTrash);
      void doIt(toTrash, w);
      return false;
    };
    // Waiting for its second click, the delete for good already shows where it leads.
    const w = win({
      title: t('trash.delete'), house: 'route', body: HouseBody, props: ask,
      foot: [
        cancelBtn(),
        { label: t('trash.forever'), g: 'IconTrash', primary: !bin, sure: t('core.sureDelete'), onArm: (on) => show(!on && trash), run: go(false) },
        ...(bin ? [{ label: t('trash.toTrash'), g: 'IconTrash', primary: true, run: go(true) }] : []),
      ],
    });
    if (users) ask.users = users;
    else void usersOf(paths).then((found) => { ask.users = found; });
  }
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
  const named = list.length === 1 ? list[0]!.name : what;
  houseAsk({
    art: scene(all ? 'purge' : 'purgerow'), head: all ? t('trash.emptyAsk') : t('trash.purgeAsk', { what: named }),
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
