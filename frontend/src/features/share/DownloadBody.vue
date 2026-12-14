<script setup lang="ts">
// Herunterladen of several entries or a folder: the way from the folder to this device, packed by the server while it
// sends, as zip or tar.gz.
import { FieldRow, Selector, TextField } from '@glimstone/vue';
import { computed, watch } from 'vue';
import { fmtSize } from '@/core/format';
import type { Entry } from '@/files/entries';
import { t } from '@/i18n';
import HouseBody, { type Route } from '@/ui/house/HouseBody.vue';
import { plural, segItems } from '@/ui/kit';

export interface DownloadState { items: Entry[]; base: string; format: 'zip' | 'tgz'; name: string }
const props = defineProps<{ st: DownloadState; route: Route; close?: () => void }>();
const formats = [['zip', 'ZIP'], ['tgz', 'TAR.GZ']] as const;
const what = computed(() => (props.st.items.length === 1 ? props.st.items[0]!.name : plural(props.st.items.length, 'ui.objects')));
const size = computed(() => fmtSize(props.st.items.reduce((a, k) => a + (k.size || 0), 0)) || '0 B');
watch(() => props.st.format, (f) => { props.st.name = `${props.st.base}.${f === 'zip' ? 'zip' : 'tar.gz'}`; });
</script>

<template>
  <HouseBody :head="t('share.downloadAsk', { what })" :sub="t('share.downloadSub', { size })" :route="route" :close="close">
    <FieldRow :label="t('share.format')" :hint="t('share.formatTip')"><Selector id="dl-fmt" v-model="st.format" :items="segItems(formats)" size="sm" activation="manual" inline button-height /></FieldRow>
    <FieldRow :label="t('share.fileName')" class="house-field"><TextField id="dl-name" v-model="st.name" width="grow" /></FieldRow>
  </HouseBody>
</template>
