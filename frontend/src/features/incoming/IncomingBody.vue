<script setup lang="ts">
// Files shared from another app: the way from the phone to the folder they go to, asked before the upload starts.
import { FieldRow, PathField } from '@glimstone/vue';
import { computed } from 'vue';
import { fmtSize } from '@/core/format';
import { plural, t } from '@/i18n';
import HouseBody, { type Route } from '@/ui/house/HouseBody.vue';
import { pathField } from '@/ui/picker';

const props = defineProps<{ files: File[]; st: { path: string }; route: Route; close?: () => void }>();
const what = computed(() => (props.files.length === 1 ? props.files[0]!.name : plural(props.files.length, 'incoming.files')));
const size = computed(() => fmtSize(props.files.reduce((a, f) => a + f.size, 0)) || '0 B');
</script>

<template>
  <HouseBody :head="t('incoming.ask', { what })" :sub="size" :route="route" :close="close">
    <FieldRow :label="t('incoming.target')" :hint="t('incoming.targetTip')" class="house-field"><PathField v-model="st.path" v-bind="pathField('ci-target')" /></FieldRow>
  </HouseBody>
</template>
