<script setup lang="ts">
// What a symbolic link points to and the folder it goes into, behind Erweitert until one of them needs a look.
import { FieldRow, PathField, TextField } from '@glimstone/vue';
import { t } from '@/i18n';
import { pressPrimary } from '@/ui/kit';
import { pathField } from '@/ui/picker';

export interface LinkState { target: string; where: string; more: boolean }
defineProps<{ st: LinkState; folderOk: () => boolean | null; targetOk: () => boolean; missing: () => boolean }>();
</script>

<template>
  <template v-if="st.more || folderOk() === false || !targetOk()">
    <FieldRow :label="t('props.pointsTo')" :hint="t('props.pointsToTip')" class="house-field" @keydown.enter="pressPrimary"><TextField id="l-target" v-model="st.target" spellcheck="false" autocomplete="off" width="grow" mono /></FieldRow>
    <FieldRow :label="t('props.lies')" class="house-field" @keydown.enter="pressPrimary"><PathField v-model="st.where" v-bind="pathField('l-where')" /></FieldRow>
    <p v-if="folderOk() === false" class="house-err">{{ t('ui.noFolder') }}</p>
    <p v-else-if="missing()" class="house-hint">{{ t('props.noTarget') }}</p>
  </template>
</template>
