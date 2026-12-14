<script setup lang="ts">
// Archiv testen: the archives on their way to the check, and one row per archive with how far the reading got and what
// it found. A damaged archive breaks the way where the test ended.
import { GlyphTile, Pill, ProgressBar } from '@glimstone/vue';
import { computed } from 'vue';
import { G, glyphComponent, glyphOf } from '@/core/glyphs';
import type { Entry } from '@/files/entries';
import { headOf, jobError, pctOf, phaseOf } from '@/features/jobs/label';
import { t } from '@/i18n';
import { useJobs } from '@/stores/jobs';
import HouseBody, { type Route } from '@/ui/house/HouseBody.vue';
import { plural } from '@/ui/kit';

export interface TestRow { k: Entry; path: string; size: number; members: number; done: number; state: 'waiting' | 'testing' | 'ok' | 'broken' | 'locked'; why: string }
const props = defineProps<{ st: { rows: TestRow[]; job: string }; route: Route; close?: () => void }>();
const jobs = useJobs();
const j = computed(() => (props.st.job ? jobs.find(props.st.job) : undefined));
const ended = (r: TestRow) => ['ok', 'broken', 'locked'].includes(r.state);
const through = computed(() => j.value?.state === 'done' && props.st.rows.every(ended));
const bad = computed(() => props.st.rows.filter((r) => r.state === 'broken').length);

const head = computed(() => {
  if (!j.value) return t('jobs.route.testArchive.going');
  if (through.value) return bad.value ? plural(bad.value, 'archive.broken') : props.st.rows.length === 1 ? t('archive.oneOk') : t('archive.allOk');
  return headOf(j.value);
});
const sub = computed(() => {
  if (through.value) return bad.value ? t('archive.stayRed') : undefined;
  return j.value && phaseOf(j.value) === 'failed' ? jobError(j.value) || undefined : t('archive.everyMember');
});
const phase = computed(() => (!j.value ? 'running' : through.value && bad.value ? 'failed' : phaseOf(j.value)));
</script>

<template>
  <HouseBody :head="head" :sub="sub" :route="route" :phase="phase" :pct="j ? pctOf(j) : 0" :close="close">
    <div id="at-list" class="at-list house-list">
      <div v-for="(r, i) in st.rows" :key="r.path" class="at-row" :class="{ bad: r.state === 'broken' || r.state === 'locked', good: r.state === 'ok' }" :data-at="i">
        <GlyphTile :glyph="glyphComponent(glyphOf(r.k))" ground :quiet="!r.k.dir" /><span class="bk-name">{{ r.k.name }}</span><ProgressBar class="bar" :value="r.done" :label="r.k.name" :failed="r.state === 'broken' || r.state === 'locked'" />
        <Pill class="glim-num">{{ r.state === 'ok' ? t('archive.of', { done: r.members, total: r.members }) : ended(r) ? plural(r.members, 'ui.files') : Math.round(r.done * 100) + ' %' }}</Pill>
        <Pill class="at-state" :data-tip="r.why || undefined"><G v-if="r.state === 'broken' || r.state === 'locked'" n="IconWarning" /><G v-else-if="r.state === 'ok'" n="IconCheck" />{{ t(`archive.states.${r.state}`) }}</Pill>
      </div>
    </div>
  </HouseBody>
</template>
