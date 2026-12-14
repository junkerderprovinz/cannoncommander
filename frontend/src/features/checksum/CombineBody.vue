<script setup lang="ts">
// Zusammenfügen: the way from the parts beside the picked one to the whole file they make, with its name and folder.
import { pathField } from '@/ui/picker';
import { FieldRow, PathField, TextField, Toggle } from '@glimstone/vue';
import { computed, watchEffect } from 'vue';
import { fmtSize } from '@/core/format';
import { byName, t } from '@/i18n';
import { useListing } from '@/stores/listing';
import HouseBody, { type Route } from '@/ui/house/HouseBody.vue';
import { plural } from '@/ui/kit';
import { clean, folderState, freeName, namesIn } from '@/ui/tools';

// sum names the .sha256 of the whole file beside the parts, if there is one.
export interface CombineState { dir: string; base: string; name: string; dest: string; sum: string; check: boolean; drop: boolean; file: string; ok: boolean }
const props = defineProps<{ st: CombineState; route: Route; close?: () => void }>();
const listing = useListing();

const items = computed(() => listing.lists.get(props.st.dir)?.items ?? []);
const parts = computed(() => items.value.filter((k) => !k.dir && k.name.startsWith(props.st.base + '.') && /^\d{3,}$/.test(k.name.slice(props.st.base.length + 1)))
  .sort((a, b) => byName(a.name, b.name)));
const missing = computed(() => {
  const nums = parts.value.map((p) => +p.name.slice(props.st.base.length + 1));
  return nums.length ? Array.from({ length: Math.max(...nums) }, (_, i) => i + 1).filter((i) => !nums.includes(i)) : [];
});
const total = computed(() => parts.value.reduce((a, p) => a + p.size, 0));
const ok = folderState(() => props.st.dest);
watchEffect(() => {
  const st = props.st, name = st.name.trim();
  st.file = ok.value && name ? freeName(namesIn(clean(st.dest)), name) : '';
  st.ok = !!st.file && !missing.value.length && parts.value.length >= 2;
});
</script>

<template>
  <HouseBody :head="t('checksum.combineAsk', { name: st.base })" :sub="t('checksum.partsOf', { parts: plural(parts.length, 'checksum.partsWord'), size: fmtSize(total) || '0 B' })" :route="route" :close="close">
    <p v-if="missing.length" class="house-err">{{ t('checksum.missingParts', { list: missing.map((i) => '.' + String(i).padStart(3, '0')).join(', ') }) }}</p>
    <FieldRow :label="t('checksum.name')" class="house-field"><TextField id="j-name" v-model="st.name" spellcheck="false" autocomplete="off" width="grow" /></FieldRow>
    <FieldRow :label="t('checksum.folder')" class="house-field"><PathField v-model="st.dest" v-bind="pathField('j-dest')" /></FieldRow>
    <p v-if="ok === false" class="house-err">{{ t('ui.noFolder') }}</p>
    <p v-else-if="!st.name.trim()" class="house-err">{{ t('ui.noName') }}</p>
    <p v-else-if="st.file && st.file !== st.name.trim()" class="house-hint">{{ t('checksum.takenTip') }}</p>
    <Toggle id="j-drop" v-model="st.drop" class="house-more" :label="t('checksum.dropParts')" :title="t('checksum.dropPartsTip')" />
  </HouseBody>
</template>
