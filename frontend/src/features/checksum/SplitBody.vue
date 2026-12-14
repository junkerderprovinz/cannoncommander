<script setup lang="ts">
// Datei aufteilen: the way from the file to its parts, with how big each part is and the folder they land in.
import { pathField } from '@/ui/picker';
import { segItems } from '@/ui/kit';
import { FieldRow, PathField, Selector, TextField } from '@glimstone/vue';
import { computed, watchEffect } from 'vue';
import { fmtSize } from '@/core/format';
import type { Entry } from '@/files/entries';
import { plural, t } from '@/i18n';
import HouseBody, { type Route } from '@/ui/house/HouseBody.vue';
import { folderState } from '@/ui/tools';
import { partSize } from './sums';

export interface SplitState { k: Entry; size: string; custom: string; sum: boolean; dest: string; count: number; ok: boolean }
const props = defineProps<{ st: SplitState; route: Route; close?: () => void }>();
const sizes = computed(() => ['100', '1024', '4096', 'custom'].map((s) => [s, t(`checksum.sizes.${s}`)] as const));
const ok = folderState(() => props.st.dest);
const size = computed(() => fmtSize(props.st.k.size) || '0 B');
watchEffect(() => {
  const part = partSize(props.st);
  props.st.count = part > 0 ? Math.ceil(props.st.k.size / part) : 0;
  props.st.ok = !!ok.value;
});
</script>

<template>
  <HouseBody :head="t('checksum.splitAsk', { name: st.k.name })" :sub="st.count > 1 ? t('checksum.splitSub', { size, parts: plural(st.count, 'checksum.partsCount') }) : size" :route="route" :close="close">
    <FieldRow :label="t('checksum.partSize')" :hint="t('checksum.partSizeTip')"><Selector id="t-size" v-model="st.size" :items="segItems(sizes)" size="sm" activation="manual" inline button-height /></FieldRow>
    <FieldRow v-if="st.size === 'custom'" :label="t('checksum.ownSize')"><span class="bk-range"><TextField id="t-custom" v-model="st.custom" class="glim-num" inputmode="numeric" width="short" /><span class="muted">MB</span></span></FieldRow>
    <FieldRow :label="t('checksum.folder')" class="house-field"><PathField v-model="st.dest" v-bind="pathField('t-dest')" /></FieldRow>
    <p v-if="ok === false" class="house-err">{{ t('ui.noFolder') }}</p>
    <p v-else-if="st.count < 2" class="house-hint">{{ t('checksum.smaller') }}</p>
  </HouseBody>
</template>
