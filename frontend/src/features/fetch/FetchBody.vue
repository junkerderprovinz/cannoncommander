<script setup lang="ts">
// Von Adresse laden: the way from the web to the folder, with the address, the file name it suggests and the folder.
import { pathField } from '@/ui/picker';
import { FieldRow, PathField, TextField } from '@glimstone/vue';
import { t } from '@/i18n';
import HouseBody, { type Route } from '@/ui/house/HouseBody.vue';
import { pressPrimary } from '@/ui/kit';
import { parseUrl } from './url';

export interface FetchState { url: string; name: string; typed: boolean; dest: string }
const props = defineProps<{ st: FetchState; route: Route; close?: () => void }>();

function nameFrom(u: URL) {
  const last = u.pathname.split('/').filter(Boolean).pop();
  try {
    return decodeURIComponent(last || '') || u.hostname;
  } catch {
    return last || u.hostname;
  }
}
function urlTyped() {
  const u = parseUrl(props.st.url);
  if (u && !props.st.typed) props.st.name = nameFrom(u);
}
</script>

<template>
  <HouseBody :head="st.name.trim() ? t('fetch.ask', { name: st.name.trim() }) : t('fetch.head')" :sub="t('fetch.addressTip')" :route="route" :close="close">
    <div class="house-opts" @keydown.enter="pressPrimary">
      <FieldRow :label="t('fetch.address')" class="house-field"><TextField id="fu-url" v-model="st.url" placeholder="https://example.org/datei.iso" autocomplete="off" spellcheck="false" inputmode="url" width="grow" mono @input="urlTyped" /></FieldRow>
      <FieldRow :label="t('fetch.fileName')" :hint="t('fetch.fileNameTip')" class="house-field"><TextField id="fu-name" v-model="st.name" autocomplete="off" spellcheck="false" width="grow" @input="st.typed = !!st.name.trim()" /></FieldRow>
      <FieldRow :label="t('fetch.target')" class="house-field"><PathField v-model="st.dest" v-bind="pathField('fu-dest')" /></FieldRow>
    </div>
  </HouseBody>
</template>
