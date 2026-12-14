<script setup lang="ts">
// A link on another server: its job copies the files there along the route from the files to the provider's mark,
// and the window turns into the link with its code once the job is through. Put in the background, the job runs on.
import { TextField } from '@glimstone/vue';
import { computed, onMounted, ref, watch } from 'vue';
import { ops } from '@/api/ops';
import { type Share, tools } from '@/api/tools';
import { fmtDate, fmtSize } from '@/core/format';
import { toast } from '@/core/toast';
import { closeBtn, type FootButton, type WinEntry } from '@/core/windows';
import { remotes } from '@/features/remotes/store';
import { t } from '@/i18n';
import CopyBtn from '@/ui/CopyBtn.vue';
import HouseBody, { type Phase } from '@/ui/house/HouseBody.vue';
import { end } from '@/ui/house/scenes';
import QrCode from '@/ui/QrCode.vue';
import { plural } from '@/ui/kit';
import { useJobs } from '@/stores/jobs';
import { removeLink } from './link';
import { brandArt, explain, shownRef, whyNot } from './targets';

const props = defineProps<{ link: Share; win: WinEntry; close?: () => void }>();
const jobs = useJobs();
const job = computed(() => (props.link.job ? jobs.find(props.link.job) : undefined));
const url = ref(props.link.link ?? '');

const here = computed(() => shownRef(props.link.target!, remotes.list));
const route = computed(() => ({
  from: end(props.link.kind === 'file' ? 'sheet' : props.link.kind === 'collection' ? 'sheets' : 'folder', props.link.paths.length),
  to: brandArt(here.value.brand), fromLabel: props.link.name, toLabel: here.value.title,
}));

const phase = computed<Phase>(() => {
  if (url.value) return 'done';
  const s = job.value?.state;
  return s === 'failed' || s === 'cancelled' ? 'failed' : s === 'paused' ? 'paused' : 'running';
});
const pct = computed(() => {
  const j = job.value;
  return phase.value === 'done' ? 100 : j?.totalBytes ? Math.round((j.doneBytes / j.totalBytes) * 100) : 0;
});

const head = computed(() => ({
  running: t('share.out.running', { name: here.value.title }),
  paused: t('share.out.paused'),
  done: t('share.out.done'),
  failed: t('share.out.failed', { name: here.value.title }),
  ask: '',
})[phase.value]);
const terms = computed(() => {
  const l = props.link;
  return [
    l.expires ? t('share.out.until', { date: fmtDate(Date.parse(l.expires)) }) : t('share.out.forever'),
    ...(l.limit ? [plural(l.limit, 'share.out.downloads')] : []),
    ...(l.password ? [t('share.out.withPassword')] : []),
  ].join(', ');
});
const sub = computed(() => {
  if (phase.value === 'done') return terms.value;
  const j = job.value;
  if (phase.value === 'failed') return explain(j?.errorCode, j?.errorParams) ?? j?.error;
  return undefined;
});
const facts = computed(() => {
  const j = job.value;
  if (!j || phase.value === 'done' || phase.value === 'failed' || !j.totalBytes) return [];
  return [`${pct.value} %`, t('share.out.of', { done: fmtSize(j.doneBytes), total: fmtSize(j.totalBytes) })];
});

// The job's result carries the address, and the link itself has it once the job wrote it there.
watch(() => job.value?.state, (s) => {
  if (s !== 'done' || url.value) return;
  const got = (job.value?.result as { link?: string } | undefined)?.link;
  if (got) url.value = got;
  else tools.getShare(props.link.id).then((sh) => { url.value = sh.link ?? ''; }, () => {});
}, { immediate: true });

const drop = () => { tools.dropShare(props.link.id).then(() => toast(t('share.removed')), (e) => toast(whyNot(e), 'warn')); };
const keep = (run: () => unknown) => () => { void run(); return false; };
function foot(): FootButton[] {
  const j = job.value;
  const background = { label: t('jobs.background'), g: 'IconWindowMinimise', wayOut: true };
  const cancel = { label: t('jobs.cancel'), g: 'IconClose', run: drop };
  switch (phase.value) {
    case 'done':
      return [removeLink(props.link.id), { label: t('share.done'), g: 'IconCheck', primary: true }];
    case 'failed':
      return [{ label: t('jobs.retry'), g: 'IconRefresh', run: keep(() => j && jobs.retry(j)) }, { ...closeBtn(), primary: true }];
    case 'paused':
      return [background, cancel, { label: t('jobs.resume'), g: 'IconPlay', primary: true, run: keep(() => j && jobs.pause(j)) }];
    default:
      return [background, ...(j ? [{ label: t('jobs.pause'), g: 'IconPause', run: keep(() => jobs.pause(j)) }] : []), cancel];
  }
}
watch([phase, job], () => { props.win.foot = foot(); }, { immediate: true });

// The job may have started before this tab heard of it.
onMounted(() => {
  const id = props.link.job;
  if (id && !job.value) ops.job(id).then((j) => jobs.adopt(j), () => {});
});
</script>

<template>
  <HouseBody :head="head" :sub="sub" :route="route" :phase="phase" :pct="pct" :close="close">
    <template v-if="phase === 'done'" #stage><span class="house-qr"><QrCode :value="url" :size="152" /></span></template>
    <p v-if="facts.length" class="house-facts glim-num"><span v-for="f in facts" :key="f">{{ f }}</span></p>
    <div v-if="phase === 'done'" class="house-link">
      <TextField :model-value="url" readonly :aria-label="t('share.link')" width="grow" mono /><CopyBtn :text="url" :tip="t('share.copyLink')" :done="t('share.linkCopied')" />
    </div>
  </HouseBody>
</template>
