<script setup lang="ts">
// The job a route window started, on the way the window asked about: it fills as the job goes, the goal takes a seal
// once it is through, and a break marks where it stopped. Opened up, it shows the speed over the course of the job.
import { Checkbox } from '@glimstone/vue';
import { computed } from 'vue';
import { fmtLeft, fmtSize } from '@/core/format';
import { prefs, setPref } from '@/core/prefs';
import { split } from '@/files/paths';
import { t } from '@/i18n';
import { useJobs } from '@/stores/jobs';
import HouseBody, { type Phase, type Route } from '@/ui/house/HouseBody.vue';
import { jobError, objects, pctOf, took } from './label';
import Throughput from './Throughput.vue';

const props = defineProps<{ id: string; route: Route; close?: () => void }>();
const jobs = useJobs();
const j = computed(() => jobs.find(props.id));

const PHASES: Partial<Record<string, Phase>> = { running: 'running', done: 'done', failed: 'failed', cancelled: 'failed' };
const phase = computed(() => PHASES[j.value!.state] ?? 'paused');
const bytes = computed(() => !!j.value!.totalBytes && j.value!.kind !== 'trash' && j.value!.kind !== 'delete');
const what = computed(() => (j.value!.count === 1 ? j.value!.name : objects(j.value!.count)));
const head = computed(() => {
  const { kind, state } = j.value!;
  if (state === 'done') return t(`jobs.route.${kind}.done`, { what: what.value });
  if (phase.value === 'failed') return t(`jobs.route.${kind}.stopped`);
  if (state === 'running') return t(`jobs.route.${kind}.going`);
  return state === 'paused' ? t('jobs.route.paused') : t('jobs.route.waiting');
});
const sub = computed(() => {
  const x = j.value!;
  if (x.state === 'failed') return jobError(x) || undefined;
  if (x.state !== 'done' || !x.startedAt || !x.finishedAt) return undefined;
  const secs = (Date.parse(x.finishedAt) - Date.parse(x.startedAt)) / 1000;
  return t('jobs.route.took', { what: bytes.value ? fmtSize(x.totalBytes) : what.value, took: took(secs) });
});
// How far it got, in one quiet line under the question, while there is a way left to go.
const facts = computed(() => {
  const x = j.value!;
  if (x.state === 'done') return [];
  const why = x.state === 'queued' ? (x.reason === 'parity' ? t('jobs.parity') : t('jobs.place', { n: x.place ?? 1 })) : x.state === 'asking' ? t('jobs.asking') : '';
  return [
    `${Math.round(pctOf(x))} %`,
    bytes.value ? t('jobs.of', { done: fmtSize(x.doneBytes) || '0 B', total: fmtSize(x.totalBytes) }) : t('jobs.itemsDone', { done: x.doneFiles, total: x.totalFiles }),
    x.state === 'running' && x.rate ? t('jobs.perSecond', { size: fmtSize(x.rate) }) : '',
    x.state === 'running' && x.left != null ? fmtLeft(x.left) : '',
    why,
  ].filter(Boolean);
});
const file = computed(() => (j.value?.current && j.value.state === 'running' ? split(j.value.current).pop() : ''));
const keep = computed({ get: () => prefs.keepJobWindow === true, set: (on: boolean) => setPref('keepJobWindow', on) });
</script>

<template>
  <HouseBody v-if="j" :head="head" :sub="sub" :route="route" :phase="phase" :pct="pctOf(j)" :leaving="j.kind === 'move'" :close="close">
    <p v-if="facts.length" class="house-facts glim-num"><span v-for="f in facts" :key="f">{{ f }}</span></p>
    <template v-if="prefs.jobDetails">
      <Throughput v-if="bytes" :job="j" />
      <span v-if="file" class="jf-file mono">{{ file }}</span>
      <Checkbox v-model="keep" class="jf-keep" :label="t('jobs.keepOpen')" />
    </template>
  </HouseBody>
</template>
