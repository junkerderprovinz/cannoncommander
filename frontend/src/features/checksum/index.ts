// Prüfsummen erstellen und prüfen, Datei aufteilen und Zusammenfügen. Hashing and checking run as jobs on the server;
// the windows follow them as they read and show what they found.
import { Checkbox } from '@glimstone/vue';
import { computed, h, reactive, watch } from 'vue';
import type { Job } from '@/api/ops';
import { type ChecksumResult, type CombineResult, type SplitResult, tools, type VerifyResult } from '@/api/tools';
import { action } from '@/core/actions';
import { GB } from '@/core/format';
import { toast } from '@/core/toast';
import { view } from '@/core/views';
import { cancelBtn, closeBtn, type FootButton, win } from '@/core/windows';
import { join, outsideArchive, parent, split } from '@/files/paths';
import { footFollows } from '@/features/jobs/follow';
import { kindLabels, placeName } from '@/features/jobs/label';
import { t, tl } from '@/i18n';
import { useJobs } from '@/stores/jobs';
import { usePanels } from '@/stores/panels';
import { end, pile } from '@/ui/house/scenes';
import { plural, setPrimary } from '@/ui/kit';
import { clean, doneToast, namesIn, reveal, startJob } from '@/ui/tools';
import CombineBody, { type CombineState } from './CombineBody.vue';
import SplitBody, { type SplitState } from './SplitBody.vue';
import SumsBody, { type SumRow, type SumsState } from './SumsBody.vue';
import VerifyBody, { type VerifyRow, type VerifyState } from './VerifyBody.vue';
import { lineName, partSize, SUMFILE } from './sums';
import './checksum.css';

function sumsWindow() {
  const F = usePanels(), jobs = useJobs(), dir = F.T().path, sel = F.sel();
  const loose = sel.filter((k) => !k.dir && !SUMFILE.test(k.name));
  if (!loose.length && !sel.some((k) => k.dir)) return toast(t('checksum.noFiles'), 'warn');
  const base = sel.length === 1 ? sel[0]!.name : (split(dir).pop() || 'pruefsummen').replace('::', '');
  const st: SumsState = reactive({ algo: 'sha256', rows: [], dir: outsideArchive(dir), name: '', touched: false, job: null, result: null });
  const fresh = (): SumRow[] => loose.map((k) => ({ name: k.name, size: k.size || 0, state: 'wait' }));

  async function compute() {
    if (st.job && jobs.find(st.job.id)?.state !== 'done') await jobs.cancel(st.job).catch(() => {});
    Object.assign(st, { rows: fresh(), job: null, result: null });
    if (!st.touched) st.name = `${base}.${st.algo}`;
    try {
      const job = await jobs.start({ kind: 'checksum', params: { sources: sel.map((k) => join(k.at || dir, k.name)), algo: st.algo } });
      st.job = job;
      jobs.whenDone(job, (j) => {
        if (st.job?.id !== j.id) return;
        if (j.state === 'done') {
          st.result = j.result as ChecksumResult;
          st.rows = st.result.files.map((f) => ({ name: f.name, size: 0, state: 'done', hash: f.hash }));
        }
      });
    } catch (e) {
      toast((e as Error).message, 'warn');
    }
  }
  const what = sel.length === 1 ? sel[0]!.name : plural(sel.length, 'ui.objects');
  const ends = { from: pile(sel), to: end('sums') };
  const route = computed(() => ({ ...ends, fromLabel: what, toLabel: st.name.trim() || `${base}.${st.algo}` }));
  const w = win({
    title: t('checksum.make'), house: 'route', body: SumsBody, props: reactive({ st, route }), foot: [closeBtn()], closeOnBackdrop: false,
    onClose: () => { const j = st.job && jobs.find(st.job.id); if (j && j.state !== 'done') void jobs.cancel(j).catch(() => {}); },
  });
  const saveBtn = (): FootButton => ({ label: t('checksum.saveAs', { ext: st.algo }), g: 'IconSave', primary: true, disabled: !st.result || !st.name.trim(), run: () => { void save(); return false; } });
  footFollows(w, () => (st.job ? jobs.find(st.job.id) ?? st.job : undefined), { background: false, retry: compute, done: () => [closeBtn(), saveBtn()] });

  async function save() {
    const target = clean(st.dir), name = st.name.trim();
    if (!st.result || !name) return;
    const path = join(target, name);
    const text = st.result.files.map((f) => lineName(f.hash, f.path, target)).join('');
    try {
      await tools.saveText(path, text);
      void reveal(path);
      doneToast(t('checksum.saved', { path }), path);
    } catch (e) {
      toast(t('checksum.saveFailed', { error: (e as Error).message }), 'warn');
    }
  }
  watch(() => st.algo, compute, { immediate: true });
  watch(() => [!!st.result, st.name, st.algo], () => { if (st.result) setPrimary(w, { label: t('checksum.saveAs', { ext: st.algo }), disabled: !st.name.trim() }); });
  // Files found inside folders appear as the job reaches them.
  watch(() => (st.job ? jobs.find(st.job.id)?.current : undefined), (cur) => {
    if (!cur || st.result) return;
    let at = st.rows.findIndex((r) => r.name === cur);
    if (at < 0) { st.rows.push({ name: cur, size: 0, state: 'read' }); at = st.rows.length - 1; }
    st.rows.forEach((r, i) => { r.state = i < at ? 'done' : i === at ? 'read' : r.state === 'done' ? 'done' : 'wait'; });
  });
}

function verifyWindow() {
  const F = usePanels(), jobs = useJobs(), files = view.id === 'files';
  const dir = files ? F.T().path : outsideArchive(F.T().path);
  const cur = files ? F.sel().find((k) => !k.dir && SUMFILE.test(k.name)) : undefined;
  const st: VerifyState = reactive({ mode: cur ? 'file' : 'paste', file: cur ? join(cur.at || dir, cur.name) : '', text: '', dir, rows: null, empty: 'pick', seen: 0, job: '' });
  const checkBtn = (): FootButton => ({ label: t('checksum.check'), g: 'IconShieldOn', primary: true, run: () => { void check(); return false; } });
  let asked = 0;
  async function check() {
    const n = ++asked;
    st.job = '';
    w.foot = [closeBtn(), checkBtn()];
    let lines;
    try {
      lines = await tools.parseSums(st.mode === 'file' ? { path: st.file.trim() } : { text: st.text });
    } catch {
      if (n === asked) Object.assign(st, { rows: null, empty: 'noFile' });
      return;
    }
    if (n !== asked) return;
    if (!lines.length) return void Object.assign(st, { rows: null, empty: 'noSums' });
    st.rows = lines.map((l): VerifyRow => ({ name: l.name || l.bad || '', state: 'wait', bad: !!l.bad }));
    st.seen = 0;
    try {
      const job = await jobs.start({ kind: 'verify', params: st.mode === 'file' ? { file: st.file.trim() } : { text: st.text, dir: clean(st.dir) } });
      if (n !== asked) return;
      st.job = job.id;
      const stop = watch(() => jobs.find(job.id)?.doneFiles ?? 0, (done) => { if (n === asked) st.seen = Math.min(done, st.rows!.length); });
      jobs.whenDone(job, (j: Job) => {
        stop();
        if (n !== asked || j.state !== 'done') return;
        (j.result as VerifyResult).lines.forEach((l, i) => Object.assign(st.rows![i]!, { state: l.state, algo: l.algo, found: l.state !== 'missing' && l.state !== 'bad' }));
        st.seen = st.rows!.length;
      });
    } catch (e) {
      toast((e as Error).message, 'warn');
    }
  }
  const ends = { from: end('sums'), to: end('shield') };
  const route = computed(() => ({
    ...ends, fromLabel: st.mode === 'file' ? split(st.file.trim()).pop() || t('checksum.fromFile') : t('checksum.pasted'),
    toLabel: placeName(st.mode === 'file' && st.file.trim() ? parent(st.file.trim()) : clean(st.dir)),
  }));
  const w = win({
    title: t('checksum.verify'), house: 'route', body: VerifyBody, props: reactive({ st, check, route }), foot: [closeBtn(), checkBtn()], closeOnBackdrop: false,
  });
  footFollows(w, () => (st.job ? jobs.find(st.job) : undefined), { background: false, retry: check, done: () => [closeBtn(), checkBtn()] });
  if (cur) void check();
}

const SumBox = ({ st }: { st: SplitState }) => h(Checkbox, { id: 't-sum', modelValue: st.sum, 'onUpdate:modelValue': (on: boolean) => { st.sum = on; }, label: t('checksum.addSum'), title: t('checksum.addSumTip') });
const AfterCheck = ({ st }: { st: CombineState }) => (st.sum
  ? h(Checkbox, { id: 'j-check', modelValue: st.check, 'onUpdate:modelValue': (on: boolean) => { st.check = on; }, label: t('checksum.checkAfter'), title: t('checksum.checkWith', { name: st.sum }) })
  : null);

function splitWindow() {
  const F = usePanels(), dir = F.T().path, k = F.sel().find((x) => !x.dir)!;
  const st: SplitState = reactive({ k, size: k.size > 4 * GB ? '4096' : k.size > GB ? '1024' : '100', custom: '700', sum: true, dest: outsideArchive(dir), count: 0, ok: false });
  const ends = { from: end('sheet'), to: end('sheets') };
  const route = computed(() => ({ ...ends, fromLabel: k.name, toLabel: placeName(clean(st.dest)) }));
  const w = win({
    title: t('checksum.split'), house: 'route', body: SplitBody, props: reactive({ st, route }), startBody: SumBox,
    foot: [cancelBtn(), { label: t('checksum.split'), g: 'IconCompressMax', primary: true, disabled: true, run: () => {
      if (st.count < 2 || !st.ok) return false;
      const dest = clean(st.dest);
      void startJob(w, 'split', { path: join(k.at || dir, k.name), dest, partSize: partSize(st), sum: st.sum }, (j) => {
        const r = j.result as SplitResult;
        void reveal(r.first);
        doneToast(plural(r.parts, 'checksum.splitDone', { dest }), r.first, j);
      });
      return false;
    } }],
  });
  watch(() => [st.count, st.ok], () => setPrimary(w, { disabled: !st.ok || st.count < 2 }), { immediate: true });
}

function combineWindow() {
  const F = usePanels(), dir = F.T().path, pick = F.sel().find((k) => /\.\d{3,}$/.test(k.name));
  if (!pick) return toast(t('checksum.pickPart'), 'warn');
  const base = pick.name.replace(/\.\d{3,}$/, '');
  const sum = namesIn(dir).has(base + '.sha256') ? base + '.sha256' : '';
  const st: CombineState = reactive({ dir, base, name: base, dest: outsideArchive(dir), sum, check: !!sum, drop: false, file: '', ok: false });
  const ends = { from: end('sheets'), to: end('sheet') };
  const route = computed(() => ({ ...ends, fromLabel: placeName(dir), toLabel: st.file || st.name.trim() || base }));
  const w = win({
    title: t('checksum.combine'), house: 'route', body: CombineBody, props: reactive({ st, route }), startBody: AfterCheck,
    foot: [cancelBtn(), { label: t('checksum.combine'), g: 'IconMerge', primary: true, disabled: true, run: () => {
      if (!st.ok) return false;
      const file = st.file, check = st.check;
      void startJob(w, 'combine', { path: join(dir, pick.name), name: st.name.trim(), dest: clean(st.dest), check, drop: st.drop }, (j) => {
        const r = j.result as CombineResult;
        void reveal(r.path);
        doneToast(t(r.checked ? 'checksum.combinedChecked' : 'checksum.combined', { path: r.path }), r.path, j);
      }, { failed: (j) => (check && /checksum/.test(j.error || '') ? t('checksum.sumWrong', { file }) : undefined) });
      return false;
    } }],
  });
  watch(() => st.ok, (ok) => setPrimary(w, { disabled: !ok }), { immediate: true });
}

export default function setup() {
  action('checksum', { label: tl('checksum.make'), g: 'IconShieldOn', needs: 'sel', run: sumsWindow });
  action('checksumVerify', { label: tl('checksum.verify'), g: 'IconShieldOn', run: verifyWindow });
  action('split', { label: tl('checksum.split'), g: 'IconCompressMax', needs: 'file', run: splitWindow });
  action('combine', { label: tl('checksum.combine'), g: 'IconMerge', needs: 'file', run: combineWindow });
  kindLabels.split = (_j, what) => t('checksum.jobSplit', { what });
  kindLabels.combine = (_j, what) => t('checksum.jobCombine', { what });
  kindLabels.checksum = (_j, what) => t('checksum.jobChecksum', { what });
  kindLabels.verify = (_j, what) => t('checksum.jobVerify', { what });
}

