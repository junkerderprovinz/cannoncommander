<script setup lang="ts">
// Entpacken: the way out of the archive into a folder, with the folder and what to do with names that exist below.
import { pathField } from '@/ui/picker';
import { FieldRow, PasswordField, PathField, Selector } from '@glimstone/vue';
import { computed, watchEffect } from 'vue';
import { fmtSize } from '@/core/format';
import type { Entry } from '@/files/entries';
import { t } from '@/i18n';
import { placeName } from '@/features/jobs/label';
import HouseBody from '@/ui/house/HouseBody.vue';
import { end } from '@/ui/house/scenes';
import { eyeWords, plural, segItems } from '@/ui/kit';
import { clean, folderState } from '@/ui/tools';
import { stripArchive } from './names';

export interface UnpackState {
  inside: boolean; items: Entry[]; archive: string; dest: string; own: boolean; clash: 'skip' | 'both' | 'replace';
  password: string; locked: boolean; ok: boolean; size: number | null;
}
const props = defineProps<{ st: UnpackState; close?: () => void }>();
const clashes = computed(() => [['skip', t('archive.skip'), 'IconForward'], ['both', t('archive.both'), 'IconCopy'], ['replace', t('archive.replace'), 'IconSync']] as const);
const ok = folderState(() => props.st.dest);
watchEffect(() => { props.st.ok = !!ok.value; });
const what = computed(() => {
  const { inside, items, archive } = props.st;
  const one = items.length === 1 ? items[0]!.name : '';
  if (inside) return t('archive.fromArchive', { objects: one || plural(items.length, 'ui.objects'), name: archive });
  return one || plural(items.length, 'archive.archives');
});
const source = computed(() => (props.st.inside ? props.st.archive : props.st.items[0]!.name));
const ends = { from: end('zip'), to: end('folder') };
const route = computed(() => ({
  ...ends, fromLabel: props.st.inside ? props.st.archive : what.value,
  toLabel: props.st.own ? stripArchive(source.value) : placeName(clean(props.st.dest)),
}));
</script>

<template>
  <HouseBody :head="t('archive.unpackAsk', { what })" :sub="st.size != null ? t('archive.yields', { size: fmtSize(st.size) || '0 B' }) : undefined" :route="route" :close="close">
    <FieldRow :label="t('archive.folder')" class="house-field"><PathField v-model="st.dest" v-bind="pathField('x-dest')" /></FieldRow>
    <p v-if="ok === false" class="house-err">{{ t('ui.noFolder') }}</p>
    <FieldRow :label="t('archive.clash')" :hint="t('archive.clashTip')"><Selector id="x-clash" v-model="st.clash" :items="segItems(clashes)" size="sm" activation="manual" inline button-height /></FieldRow>
    <FieldRow v-if="st.locked" :label="t('archive.unpackPassword')" :hint="t('archive.unpackPasswordTip')" class="house-field"><PasswordField id="x-pw" v-model="st.password" width="grow" autocomplete="new-password" :text="eyeWords()" /></FieldRow>
  </HouseBody>
</template>
