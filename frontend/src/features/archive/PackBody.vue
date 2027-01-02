<script setup lang="ts">
// Verpacken: the way from what is packed into the archive it becomes, with its name and folder below. Format,
// compression and password wait behind Erweitert.
import { pathField } from '@/ui/picker';
import { FieldRow, PasswordField, PathField, Pill, Selector, TextField } from '@glimstone/vue';
import { computed, watch, watchEffect } from 'vue';
import { fmtSize } from '@/core/format';
import type { Entry } from '@/files/entries';
import { t } from '@/i18n';
import HouseBody, { type Route } from '@/ui/house/HouseBody.vue';
import { eyeWords, plural, segItems } from '@/ui/kit';
import { clean, folderState, freeName, namesIn } from '@/ui/tools';

export interface PackState {
  items: Entry[]; name: string; format: string; level: string; password: string; dest: string; formats: string[]; file: string;
  // What the archive would weigh, guessed from how well each kind of file packs.
  size: number; more: boolean;
  // Whether the password was typed twice the same, or not at all.
  agreed: boolean;
}
const props = defineProps<{ st: PackState; route: Route; close?: () => void }>();

const what = computed(() => (props.st.items.length === 1 ? props.st.items[0]!.name : plural(props.st.items.length, 'ui.objects')));
const formats = computed(() => props.st.formats.map((f) => [f, f] as const));
const levels = computed(() => ['0', '3', '6', '9'].map((l) => [l, t(`archive.levels.${l}`)] as const));
const tar = computed(() => props.st.format.startsWith('tar'));
watch(tar, (no) => { if (no) props.st.password = ''; });

const ok = folderState(() => props.st.dest);
const wanted = computed(() => `${props.st.name.trim()}.${props.st.format}`);
watchEffect(() => { props.st.file = ok.value && props.st.name.trim() ? freeName(namesIn(clean(props.st.dest)), wanted.value) : ''; });
</script>

<template>
  <HouseBody :head="t('archive.packAsk', { what })" :sub="t('archive.about', { size: fmtSize(st.size) })" :route="route" :close="close">
    <FieldRow :label="t('archive.name')" class="house-field"><span class="bk-namef"><TextField id="k-name" v-model="st.name" spellcheck="false" autocomplete="off" width="grow" /><Pill id="k-ext" class="mono">.{{ st.format }}</Pill></span></FieldRow>
    <FieldRow :label="t('archive.folder')" class="house-field"><PathField v-model="st.dest" v-bind="pathField('k-dest')" /></FieldRow>
    <p v-if="ok === false" class="house-err">{{ t('ui.noFolder') }}</p>
    <p v-else-if="!st.name.trim()" class="house-err">{{ t('ui.noName') }}</p>
    <p v-else-if="st.file && st.file !== wanted" class="house-hint">{{ t('archive.takenTip') }}</p>
    <div v-if="st.more" class="house-opts">
      <FieldRow :label="t('archive.format')" :hint="t('archive.formatTip')"><Selector id="k-fmt" v-model="st.format" :items="segItems(formats)" size="sm" activation="manual" button-height /></FieldRow>
      <FieldRow :label="t('archive.level')" :hint="t('archive.levelTip')"><Selector id="k-level" v-model="st.level" :items="segItems(levels)" size="sm" activation="manual" button-height /></FieldRow>
      <FieldRow :label="t('archive.password')" :hint="t('archive.passwordTip')"><PasswordField id="k-pw" v-model="st.password" confirm optional width="medium" :placeholder="t('archive.noPassword')" :disabled="tar" :text="eyeWords()" @confirmed-change="st.agreed = $event" /></FieldRow>
    </div>
  </HouseBody>
</template>
