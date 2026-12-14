<script setup lang="ts">
// Konflikte: both versions of the name side by side above the question, with what is newer or larger called out. The
// foot's buttons answer it, and the switch lets one of them answer every name left.
import { Toggle } from '@glimstone/vue';
import { computed, ref, watch } from 'vue';
import { api } from '@/api/client';
import type { ConflictSide, JobConflict } from '@/api/ops';
import { fmtSize, fmtTime } from '@/core/format';
import { kindOf } from '@/core/glyphs';
import { split } from '@/files/paths';
import { plural, t } from '@/i18n';
import HouseBody from '@/ui/house/HouseBody.vue';
import { end } from '@/ui/house/scenes';
import { freeName } from '@/ui/tools';

const props = defineProps<{ conflicts: JobConflict[]; dest: string; st: { at: number; all: boolean }; later?: boolean; close?: () => void }>();
const c = computed(() => props.conflicts[props.st.at]!);
const left = computed(() => props.conflicts.length - props.st.at - 1);
const name = computed(() => split(c.value.key).pop() || c.value.key);
const dirs = computed(() => c.value.source.dir && c.value.target.dir);
const image = computed(() => !c.value.source.dir && kindOf({ name: name.value }) === 'img');
const pic = computed(() => end(c.value.source.dir ? 'folder' : 'sheet'));
const sub = computed(() => [
  ...(props.conflicts.length > 1 ? [t('transfer.conflictStep', { at: props.st.at + 1, n: props.conflicts.length })] : []),
  t(dirs.value ? 'transfer.conflictDir' : 'transfer.conflictFile', { dest: props.dest }),
].join(' '));
const hint = computed(() => t(dirs.value ? 'transfer.bothDir' : 'transfer.bothFile', { both: freeName(new Set([name.value]), name.value) }));

const newer = (a: ConflictSide, b: ConflictSide) => Date.parse(a.mtime) > Date.parse(b.mtime) + 60000;
const size = (n: ConflictSide) => (n.dir ? plural(n.entries ?? 0, 'transfer.entries') + ' · ' : '') + (fmtSize(n.size) || '0 B');
const sides = computed(() => [
  { key: 'source', label: t('transfer.sideNew'), side: c.value.source, bigger: c.value.source.size > c.value.target.size, newer: newer(c.value.source, c.value.target) },
  { key: 'target', label: t('transfer.sideOld'), side: c.value.target, bigger: c.value.target.size > c.value.source.size, newer: newer(c.value.target, c.value.source) },
]);
// A photo that cannot be made, such as one the server has no preview for, falls back to the picture of a file.
const broken = ref(new Set<string>());
watch(() => props.st.at, () => { broken.value = new Set(); });
</script>

<template>
  <HouseBody :head="t('transfer.conflictAsk', { name })" :sub="sub" layout="choice" :close="close">
    <template #stage>
      <div class="house-versus" :data-i="st.at">
        <div v-for="s in sides" :key="s.key" class="house-side">
          <img v-if="image && !broken.has(s.key)" class="house-photo" :src="api.thumbUrl(s.side.path, 'large', Date.parse(s.side.mtime))" alt="" @error="broken = new Set([...broken, s.key])">
          <span v-else class="house-tile" v-html="pic"></span>
          <b>{{ s.label }}</b>
          <span class="glim-num" :class="{ win: s.bigger }">{{ size(s.side) }}<em v-if="s.bigger"> {{ t('transfer.bigger') }}</em></span>
          <span class="glim-num" :class="{ win: s.newer }">{{ fmtTime(Date.parse(s.side.mtime)) }}<em v-if="s.newer"> {{ t('transfer.newer') }}</em></span>
        </div>
      </div>
    </template>
    <p class="house-hint">{{ hint }}</p>
    <Toggle v-if="later" v-model="st.all" class="house-more" :label="t('transfer.forAll')" />
    <Toggle v-else-if="left > 0" v-model="st.all" class="house-more" :label="plural(left, 'transfer.forRest')" />
  </HouseBody>
</template>
