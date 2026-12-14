<script setup lang="ts">
// Prüfsummen prüfen: a list from a file or pasted lines on its way to the check, and what each line found. A file that
// differs or is missing breaks the way.
import { pathField } from '@/ui/picker';
import { FieldRow, GlyphTile, PathField, Pill, ProgressBar, Selector, TextArea, TextField } from '@glimstone/vue';
import { computed, nextTick, ref, watch } from 'vue';
import type { Algo } from '@/api/tools';
import { glyphComponent, glyphOf } from '@/core/glyphs';
import { headOf, jobError, pctOf, phaseOf } from '@/features/jobs/label';
import { t } from '@/i18n';
import { useJobs } from '@/stores/jobs';
import HouseBody, { type Route } from '@/ui/house/HouseBody.vue';
import { plural, segItems } from '@/ui/kit';

export interface VerifyRow { name: string; state: 'wait' | 'ok' | 'mismatch' | 'missing' | 'bad'; bad?: boolean; algo?: Algo; found?: boolean }
export interface VerifyState { mode: 'file' | 'paste'; file: string; text: string; dir: string; rows: VerifyRow[] | null; empty: 'pick' | 'noFile' | 'noSums'; seen: number; job: string }
const props = defineProps<{ st: VerifyState; check: () => void; route: Route; close?: () => void }>();
const jobs = useJobs();

const modes = computed(() => [['file', t('checksum.fromFile')], ['paste', t('checksum.pasted')]] as const);
const fileField = ref<InstanceType<typeof TextField> | null>(null), textField = ref<InstanceType<typeof TextArea> | null>(null);
watch(() => props.st.mode, async (m) => { await nextTick(); (m === 'file' ? fileField.value?.input : textField.value?.input)?.focus(); });

const j = computed(() => (props.st.rows && props.st.job ? jobs.find(props.st.job) : undefined));
const of = (s: VerifyRow['state']) => (props.st.rows ?? []).filter((r) => r.state === s).length;
const through = computed(() => j.value?.state === 'done' && props.st.seen >= props.st.rows!.length);
const off = computed(() => of('mismatch') + of('missing') > 0);
const count = computed(() => {
  const rows = props.st.rows ?? [], seen = rows.filter((r) => r.state !== 'wait').length;
  return [plural(rows.length, 'ui.files'), seen && plural(of('ok'), 'checksum.okCount'), of('mismatch') && plural(of('mismatch'), 'checksum.offCount'),
    of('missing') && plural(of('missing'), 'checksum.missingCount')].filter(Boolean).join(', ');
});
const head = computed(() => {
  if (!j.value) return t('checksum.verify');
  if (through.value) return off.value ? t('checksum.someOff') : t('checksum.allMatch');
  return headOf(j.value);
});
const sub = computed(() => {
  const rows = props.st.rows;
  if (!rows) return props.st.empty === 'pick' ? t('checksum.pick') : undefined;
  if (through.value) return of('mismatch') ? t('checksum.damagedHint') : undefined;
  if (j.value && phaseOf(j.value) === 'failed') return jobError(j.value) || undefined;
  return t('checksum.checkingOf', { n: Math.min(props.st.seen + 1, rows.length), total: rows.length });
});
const phase = computed(() => (!j.value ? 'ask' : through.value ? (off.value ? 'failed' : 'done') : phaseOf(j.value)));
const width = (r: VerifyRow, i: number) => (r.state !== 'wait' || i < props.st.seen ? 1 : i === props.st.seen ? 0.5 : 0);
</script>

<template>
  <HouseBody :head="head" :sub="sub" :route="route" :phase="phase" :pct="j ? pctOf(j) : 0" :close="close">
    <FieldRow :label="t('checksum.sums')"><Selector id="v-mode" v-model="st.mode" :items="segItems(modes)" size="sm" activation="manual" inline button-height /></FieldRow>
    <div class="bk-swap">
      <div class="bk-swap-a" :hidden="st.mode !== 'file'"><FieldRow :label="t('checksum.file')" :hint="t('checksum.fileTip')" class="house-field"><TextField id="v-file" ref="fileField" v-model="st.file" :placeholder="t('checksum.fileExample')" spellcheck="false" autocomplete="off" width="grow" mono @keydown.enter.prevent="check" /></FieldRow></div>
      <div class="bk-swap-b" :hidden="st.mode !== 'paste'"><TextArea id="v-text" ref="textField" v-model="st.text" rows="3" :placeholder="t('checksum.pastePlaceholder')" spellcheck="false" mono />
        <FieldRow :label="t('checksum.filesIn')" class="house-field"><PathField v-model="st.dir" v-bind="pathField('v-dir')" /></FieldRow></div>
    </div>
    <p v-if="!st.rows && st.empty !== 'pick'" class="house-err">{{ t(`checksum.${st.empty}`) }}</p>
    <template v-if="st.rows">
      <p id="v-count" class="house-hint glim-num">{{ count }}</p>
      <div id="v-list" class="bk-list house-list">
        <div v-for="(r, i) in st.rows" :id="`v-row-${i}`" :key="i" class="bk-sum">
          <GlyphTile v-if="r.found !== false && !r.bad" :glyph="glyphComponent(glyphOf({ name: r.name }))" ground quiet /><GlyphTile v-else :glyph="glyphComponent('IconFile')" ground quiet />
          <span class="bk-name mono">{{ r.name }}</span>
          <span class="bk-hash"><span v-if="r.state !== 'wait' && r.algo" class="muted">{{ t(`checksum.algos.${r.algo}`) }}</span><ProgressBar v-else-if="!r.bad" class="bar" :value="width(r, i)" :label="r.name" /></span>
          <span class="bk-res">
            <span v-if="r.state === 'ok'" class="bk-ok"><span class="bk-dot"></span>{{ t('checksum.ok') }}</span>
            <Pill v-else-if="r.state === 'mismatch'" tone="fail">{{ t('checksum.mismatch') }}</Pill>
            <Pill v-else-if="r.state === 'missing'" tone="warn">{{ t('checksum.missing') }}</Pill>
            <Pill v-else-if="r.state === 'bad'" tone="warn">{{ t('checksum.bad') }}</Pill>
          </span>
        </div>
      </div>
    </template>
  </HouseBody>
</template>
