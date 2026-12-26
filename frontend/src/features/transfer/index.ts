// Kopieren and Verschieben: the transfer window (F5, F6), the clipboard, and the path every transfer takes, also one
// dropped onto a folder: the check with ops/preflight, Unraid's warnings, the parity question, the conflicts, the job.
import { Checkbox } from '@glimstone/vue';
import { h, reactive, watch } from 'vue';
import { ApiError } from '@/api/client';
import { type Job, ops, type Preflight, type TransferParams } from '@/api/ops';
import { action } from '@/core/actions';
import { fmtSize } from '@/core/format';
import { prefs } from '@/core/prefs';
import { toast } from '@/core/toast';
import { cancelBtn, type FootButton, win, type WinEntry } from '@/core/windows';
import { type Entry, toEntry } from '@/files/entries';
import { parent, split } from '@/files/paths';
import { plural, t, tl } from '@/i18n';
import { diskName, jobError, jobLabel, objects, placeName } from '@/features/jobs/label';
import { elevationAnswers } from '@/features/elevate/answers';
import { undoAct } from '@/features/undo/act';
import { goOnAnyway, usersOf } from '@/features/usedby/usedby';
import { useUnraid } from '@/features/unraid/state';
import { useClipboard } from '@/stores/clipboard';
import { useJobs } from '@/stores/jobs';
import { useListing } from '@/stores/listing';
import { type Transfer, usePanels } from '@/stores/panels';
import HouseBody from '@/ui/house/HouseBody.vue';
import { end, pile, scene } from '@/ui/house/scenes';
import { ask } from './ask';
import { entriesOf, keep } from './clip';
import { askRunning, resolveConflicts } from './conflicts';
import { followJob, inWindow, jobWindow } from '@/features/jobs/follow';
import LinksBody from './LinksBody.vue';
import { ensureDir, pathOf, shareRel } from './paths';
import SameFileBody, { type SafeWay } from './SameFileBody.vue';
import TransferBody, { type TransferState } from './TransferBody.vue';
import './transfer.css';

const verbOf = (kind: 'copy' | 'move') => t(`transfer.${kind}`);

// The computer's clipboard, which desktop.ts hands in, since only the desktop app reaches it.
let outside: typeof import('./outside') | undefined;
export const reachOutside = (m: typeof import('./outside')) => { outside = m; };
const share = (cut: boolean, from: string, rows: Entry[]) => (outside ? outside.share(cut, from, rows) : keep(cut, from, rows));
const warn = (e: unknown) => toast(e instanceof ApiError ? e.message : String(e), 'warn');

function paramsOf(job: Transfer): TransferParams {
  return {
    sources: job.items.map((k) => pathOf(k, job.from)), dest: job.dest,
    rule: job.rule ?? 'ask', verify: !!job.verify,
  };
}

// Hard links stand in for a copy where source and target share a disk; each item gets a second name in the target.
async function makeLinks(job: Transfer, files: number) {
  try {
    for (const k of job.items) await ops.link(pathOf(k, job.from), job.dest + '/' + k.name);
  } catch (e) {
    return toast(e instanceof ApiError && e.status === 409 ? t('transfer.noLink') : String((e as Error).message), 'warn');
  }
  const n = Math.max(files, job.items.length);
  toast(plural(n, 'transfer.linked'));
}

function askParity(size: number, hold: WinEntry[]) {
  const props = { head: t('transfer.parityAsk'), sub: t('transfer.parityText', { size: fmtSize(size) || '0 B' }), art: scene('parity') };
  return ask<'now' | 'later'>({ title: t('transfer.parityTitle'), house: 'scene', body: HouseBody, props }, [
    { label: t('transfer.parityLater'), g: 'IconQueued', answer: 'later' },
    { label: t('transfer.parityNow'), g: 'IconPlay', primary: true, answer: 'now' },
  ], false, hold);
}

function linkWindow(job: Transfer, pf: Preflight, hold: WinEntry[]) {
  const u = pf.unraid!, kind = job.kind as 'copy' | 'move';
  return ask<'link' | 'go'>({ title: t('transfer.linksTitle'), house: 'warn', body: LinksBody, props: { kind, dest: job.dest, links: u.links, linkable: u.linkable } }, [
    ...(u.linkable ? [{ label: t('transfer.linkWay'), g: 'IconLink', answer: 'link' as const }] : []),
    { label: t(`transfer.anyway.${kind}`), g: kind === 'copy' ? 'IconCopy' : 'IconMove', primary: true, answer: 'go' as const },
  ], true, hold);
}

// The trap names both safe ways: disk to disk, or share to share, which is the same folder seen from above.
function sameFileWindow(job: Transfer, pf: Preflight) {
  const trap = pf.unraid!.trap!, kind = job.kind as 'copy' | 'move', verb = verbOf(kind);
  const fromUser = job.from.startsWith('/mnt/user');
  const src = fromUser ? trap.device : split(job.from)[1]!;
  const relFrom = shareRel(job.from), relDest = shareRel(job.dest);
  const sub = (rel: string) => (rel ? '/' + rel : '');
  const shareFrom = '/mnt/user' + sub(relFrom), shareTo = '/mnt/user' + sub(relDest), diskFrom = `/mnt/${src}` + sub(relFrom);
  const st = reactive<SafeWay>({ way: 'disk', disk: trap.targets[0]?.disk ?? '' });
  const props = reactive({ kind, from: job.from, dest: job.dest, trap, st, plan: '' });
  const primary = { label: t(`transfer.safely.${kind}`), g: 'IconShieldOn', primary: true, disabled: false, run: () => {
    void go().then((started) => started || w.close());
    return false;
  } };
  const w: WinEntry = win({ title: t('transfer.sameTitle'), house: 'warn', body: SameFileBody, props, foot: [{ start: t('transfer.background') }, primary] });
  watch(st, () => {
    const nothing = st.way === 'share' && shareFrom === shareTo;
    props.plan = st.way === 'disk' ? t('transfer.planWay', { verb, from: diskFrom, to: `/mnt/${st.disk}` + sub(relDest) })
      : nothing ? t('transfer.planNothing') : t('transfer.planWay', { verb, from: shareFrom, to: shareTo });
    w.foot = w.foot.map((f) => (f.primary ? { ...f, disabled: nothing } : f));
  }, { immediate: true });
  async function go() {
    const F = usePanels(), options = { rule: job.rule, verify: job.verify, win: w };
    if (st.way === 'share') return F.transfer(kind, job.items, shareTo, shareFrom, options);
    const to = `/mnt/${st.disk}` + sub(relDest), names = new Set(job.items.map((k) => k.name));
    const found = (await useListing().load(diskFrom).catch(() => null))?.items.filter((k) => names.has(k.name)).map(toEntry) ?? [];
    if (!found.length) return toast(t('transfer.nothingOn', { disk: diskName(src) }), 'warn');
    await ensureDir(to);
    return F.transfer(kind, found, to, diskFrom, options);
  }
}

// A file whose target is the same file under another path is left alone, so the toast counts those and says what
// went over in their place.
export function doneText(done: Job, kind: 'copy' | 'move', what: string, to: string) {
  const same = (done.result as { same?: number } | undefined)?.same ?? 0;
  if (!same) return t(kind === 'copy' ? 'transfer.copied' : 'transfer.moved', { what, to });
  if (!done.doneFiles) return plural(same, kind === 'copy' ? 'transfer.nothingCopied' : 'transfer.nothingMoved');
  return t(kind === 'copy' ? 'transfer.copiedSame' : 'transfer.movedSame', { files: plural(done.doneFiles, 'jobs.files'), to, same: plural(same, 'transfer.sameSkipped') });
}

// The window that asked, or a new one for a paste or a drop, shows the job on its way; the corner hears of it once that
// is gone.
function follow(job: Job, asked: Transfer, kind: 'copy' | 'move') {
  const route = { from: pile(asked.items), to: end('folder'), fromLabel: placeName(asked.from), toLabel: placeName(asked.dest) };
  followJob(asked.win ?? jobWindow(verbOf(kind)), job, route);
  const what = job.count === 1 ? job.name : objects(job.count), to = placeName(job.dest);
  useJobs().whenDone(job, (done) => {
    if (done.state === 'done') {
      usePanels().T().marked = new Set();
      if (!inWindow(done)) toast(doneText(done, kind, what, to), 'ok', done.undo ? undoAct(done.undo) : undefined);
    } else if (done.state === 'failed') {
      void elevationAnswers(done).then((answered) => answered || inWindow(done) || toast(done.error ? t('transfer.failed', { label: jobLabel(done), error: jobError(done) })
        : t('transfer.failedPlain', { label: jobLabel(done) }), 'fault'));
    }
  });
}

// A question on the way stays in front until the transfer shows in its window, so the window under it never comes back
// in between.
export async function transfer(job: Transfer) {
  const held: WinEntry[] = [];
  try {
    return await steps(job, held);
  } finally {
    for (const w of held) w.close();
  }
}

async function steps(job: Transfer, held: WinEntry[]) {
  if (job.kind === 'link') return makeLinks(job, 0);
  const kind = job.kind, params = paramsOf(job);
  // The move window already names who uses what it takes; a paste or a drop asks here.
  if (kind === 'move' && !job.win) {
    const what = job.items.length === 1 ? job.items[0]!.name : objects(job.items.length);
    if (!(await goOnAnyway(params.sources, verbOf(kind), t('usedby.moveAnyway', { what }), verbOf(kind), 'IconMove'))) return;
  }
  let pf: Preflight;
  try { pf = await ops.preflight(kind, params); } catch (e) { return warn(e); }
  const u = pf.unraid;
  if (u?.trap) return sameFileWindow(job, pf);
  if (u?.links?.count) {
    const answer = await linkWindow(job, pf, held);
    if (answer === 'link') return makeLinks(job, u.links.count);
    if (answer !== 'go') return;
  }
  let waitForParity = false;
  if (pf.parityBusy && prefs.parityWait !== false) {
    if (!pf.big) {
      const answer = await askParity(pf.bytes, held);
      if (!answer) return;
      waitForParity = answer === 'later';
    } else toast(t('transfer.parityWaits'), 'warn');
  }
  // The same transfer, cancelled or failed before, goes on where it stopped, and what it wrote counts as done.
  if (pf.resume) {
    try {
      const again = useJobs().upsert(await ops.jobStep(pf.resume, 'retry'));
      follow(again, job, kind);
      return again;
    } catch (e) { return warn(e); }
  }
  if (pf.conflicts.length && params.rule === 'ask') {
    const decisions = await resolveConflicts(pf.conflicts, job.dest, kind, held);
    if (!decisions) return;
    params.decisions = decisions;
  }
  if (u?.wakes.length) useUnraid().wake(u.wakes);
  try {
    const started = await useJobs().start({ kind, params, waitForParity });
    follow(started, job, kind);
    return started;
  } catch (e) { return warn(e); }
}

// Left out while the target has no room, where the window asks about the disk first.
const VerifyBox = ({ st }: { st: TransferState }) => st.pf?.unraid?.space ? null : h(Checkbox, { modelValue: st.verify, 'onUpdate:modelValue': (on: boolean) => { st.verify = on; }, label: t('transfer.verify'), title: t('transfer.verifyTip') });

function transferWindow(kind: 'copy' | 'move' | 'link') {
  const F = usePanels();
  const items = F.sel(), from = F.T().path;
  const st: TransferState = reactive({ kind, items, from, dest: prefs.dual ? F.T(F.other()).path : parent(from), rule: 'ask', verify: false, pf: null });
  const dest = () => st.dest.trim().replace(/(.)\/$/, '$1');
  // Where the target has no room, the window leads with a disk that has some, so going on anyway is a quiet choice.
  const go = (): FootButton => kind === 'link'
    ? { label: t('transfer.linkWay'), g: 'IconLink', primary: true, run: () => { void F.transfer('link', items, dest(), from); } }
    : {
      label: st.pf?.unraid?.space ? t(`transfer.anyway.${kind}`) : verbOf(kind), g: kind === 'copy' ? 'IconCopy' : 'IconMove', primary: !st.pf?.unraid?.space,
      run: () => {
        void F.transfer(kind, items, dest(), from, { rule: st.rule, verify: st.verify, win: w }).then((started) => started || w.close());
        return false;
      },
    };
  const w = win({
    title: kind === 'link' ? t('transfer.hardlink') : verbOf(kind), house: 'route', body: TransferBody, props: { st },
    startBody: kind === 'link' ? undefined : VerifyBox, foot: [cancelBtn(), go()],
  });
  if (kind === 'link') return;
  if (kind === 'move') void usersOf(items.map((k) => pathOf(k, from))).then((users) => { st.users = users; });
  // The check runs again as the target changes, so the space warning follows it.
  let asked = 0, timer: ReturnType<typeof setTimeout> | undefined;
  watch(() => st.dest, () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const to = dest(), n = ++asked;
      if (!to || to === from) { st.pf = null; return; }
      ops.preflight(kind, { sources: items.map((k) => pathOf(k, from)), dest: to, rule: 'ask' })
        .then((pf) => { if (n === asked) st.pf = pf; }, () => { if (n === asked) st.pf = null; });
    }, 150);
  }, { immediate: true });
  watch(() => st.pf, () => { w.foot = [cancelBtn(), go()]; });
}

// Ctrl+V and the menu: in the desktop app the files on the computer's clipboard, else the names in the app's own. It
// says whether there was anything, so the paste event can turn a picture or a text into a file instead.
async function paste() {
  const F = usePanels(), clip = useClipboard(), dest = F.T().path;
  const got = await outside?.clipboardWins();
  if (got && (got.files.length || got.skipped)) {
    await outside!.pasteOutside(got, dest);
    return true;
  }
  const c = clip.clip;
  if (!c) return false;
  try {
    const items = c.paths ? await entriesOf(c.paths) : (await useListing().load(c.from)).items.filter((k) => c.items.includes(k.name)).map(toEntry);
    await F.transfer(c.cut ? 'move' : 'copy', items, dest, c.paths ? parent(c.paths[0]!) : c.from);
    if (c.cut) clip.clear();
  } catch (e) {
    warn(e);
  }
  return true;
}

export default function setup() {
  const F = usePanels(), clip = useClipboard(), jobs = useJobs();
  action('copy', { label: tl('transfer.copy'), g: 'IconCopy', key: 'F5', needs: 'sel', run: () => transferWindow('copy') });
  action('move', { label: tl('transfer.move'), g: 'IconMove', key: 'F6', needs: ['sel', 'writable'], run: () => transferWindow('move') });
  action('hardlink', { label: tl('transfer.hardlink'), g: 'IconLink', needs: 'sel', run: () => transferWindow('link') });
  action('transfer', { label: tl('transfer.copy'), g: 'IconCopy', hidden: true, run: (job: Transfer) => transfer(job) });

  action('clipCut', { label: tl('transfer.clipCut'), g: 'IconMove', key: 'Ctrl+x', needs: ['sel', 'writable'], run: () => {
    const rows = F.sel();
    void share(true, F.T().path, rows);
    toast(plural(rows.length, 'transfer.cut'));
  } });
  action('clipCopy', { label: tl('transfer.clipCopy'), g: 'IconCopy', key: 'Ctrl+c', needs: 'sel', run: () => {
    const rows = F.sel();
    void share(false, F.T().path, rows);
    toast(plural(rows.length, 'transfer.inClip'));
  } });
  action('clipPaste', { label: tl('transfer.clipPaste'), g: 'IconPaste', key: 'Ctrl+v', needs: 'writable', when: () => clip.ready(), run: async () => {
    if (!(await paste())) toast(t('transfer.clipEmpty'), 'warn');
  } });
  action('pasteFiles', { label: tl('transfer.clipPaste'), g: 'IconPaste', hidden: true, needs: 'writable', run: paste });
  // A job that meets a name on its way asks here, unless someone answers it in another tab first.
  jobs.onAsked((job, conflict) => askRunning(job, conflict));
}
