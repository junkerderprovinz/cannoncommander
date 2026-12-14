<script setup lang="ts">
// Prüfsummen erstellen: the files on their way to the list of sums, the method, every file with its sum as it comes
// in, and once all are in, where the list is saved.
import { glyphComponent, glyphOf } from '@/core/glyphs';
import { pathField } from '@/ui/picker';
import { FieldRow, GlyphTile, PathField, ProgressBar, Selector, TextField } from '@glimstone/vue';
import { computed } from 'vue';
import type { Job } from '@/api/ops';
import type { Algo, ChecksumResult } from '@/api/tools';
import { headOf, jobError, pctOf, phaseOf } from '@/features/jobs/label';
import { t } from '@/i18n';
import { useJobs } from '@/stores/jobs';
import CopyBtn from '@/ui/CopyBtn.vue';
import HouseBody, { type Route } from '@/ui/house/HouseBody.vue';
import { plural, segItems } from '@/ui/kit';

export interface SumRow { name: string; size: number; state: 'wait' | 'read' | 'done'; hash?: string }
export interface SumsState { algo: Algo; rows: SumRow[]; dir: string; name: string; touched: boolean; job: Job | null; result: ChecksumResult | null }
const props = defineProps<{ st: SumsState; route: Route; close?: () => void }>();
const jobs = useJobs();

const ALGOS: Algo[] = ['md5', 'sha1', 'sha256', 'sha512', 'b3'];
const algos = computed(() => ALGOS.map((a) => [a, t(`checksum.algos.${a}`)] as const));
const job = computed(() => (props.st.job ? jobs.find(props.st.job.id) : undefined));
const head = computed(() => {
  if (props.st.result) return t('checksum.madeFor', { files: plural(props.st.rows.length, 'ui.files') });
  return job.value && job.value.state !== 'done' ? headOf(job.value) : t('jobs.route.checksum.going');
});
const sub = computed(() => {
  if (props.st.result) return t('checksum.saveHint');
  const j = job.value;
  if (j && phaseOf(j) === 'failed') return jobError(j) || undefined;
  const files = j?.totalFiles || props.st.rows.length;
  return t('checksum.reading', { n: Math.min((j?.doneFiles ?? 0) + 1, Math.max(files, 1)), total: files });
});
const phase = computed(() => (props.st.result ? 'done' : job.value ? phaseOf(job.value) : 'running'));
const width = (r: SumRow) => (r.state === 'done' ? 1 : r.state === 'read' ? 0.6 : 0);
</script>

<template>
  <HouseBody :head="head" :sub="sub" :route="route" :phase="phase" :pct="job ? pctOf(job) : 0" :close="close">
    <FieldRow :label="t('checksum.algo')" :hint="t('checksum.algoTip')"><Selector id="c-algo" v-model="st.algo" :items="segItems(algos)" size="sm" activation="manual" inline button-height /></FieldRow>
    <div id="c-list" class="bk-list house-list">
      <div v-for="(r, i) in st.rows" :id="`c-row-${i}`" :key="r.name" class="bk-sum">
        <GlyphTile :glyph="glyphComponent(glyphOf({ name: r.name }))" ground quiet /><span class="bk-name" :title="r.name">{{ r.name }}</span>
        <span class="bk-hash mono"><span v-if="r.hash" :title="r.hash">{{ r.hash }}</span><ProgressBar v-else class="bar" :value="width(r)" :label="r.name" /></span>
        <CopyBtn v-if="r.hash" :text="r.hash" :tip="t('checksum.copySum')" /><span v-else></span>
      </div>
    </div>
    <template v-if="st.result">
      <FieldRow :label="t('checksum.folder')" class="house-field"><PathField v-model="st.dir" v-bind="pathField('c-dir')" /></FieldRow>
      <FieldRow :label="t('checksum.fileName')" class="house-field"><TextField id="c-name" v-model="st.name" spellcheck="false" autocomplete="off" width="grow" mono @input="st.touched = true" /></FieldRow>
    </template>
  </HouseBody>
</template>
