<script setup lang="ts">
import { FieldRow, Selector, SubCard, TextField } from '@glimstone/vue';
import { computed } from 'vue';
import type { ArrowLoopJob } from '@/api/tools';
import { t } from '@/i18n';
import HouseBody from '@/ui/house/HouseBody.vue';
import { scene } from '@/ui/house/scenes';
import { pressPrimary, segItems } from '@/ui/kit';

export interface PlanState { name: string; every: ArrowLoopJob['every']; at: string }
defineProps<{ st: PlanState; close?: () => void }>();
const art = scene('arrowloop');
const every = computed(() => (['hourly', 'daily', 'weekly'] as const).map((e) => [e, t(`arrowloop.${e}`)] as const));
</script>

<template>
  <HouseBody :head="t('arrowloop.title')" :sub="t('arrowloop.sub')" :art="art" layout="form" :close="close">
    <SubCard @keydown.enter="pressPrimary">
      <FieldRow :label="t('arrowloop.name')" :hint="t('arrowloop.nameTip')"><TextField id="al-name" v-model="st.name" width="medium" /></FieldRow>
      <FieldRow :label="t('arrowloop.every')"><Selector id="al-when" v-model="st.every" :items="segItems(every)" size="sm" activation="manual" inline button-height /></FieldRow>
      <FieldRow :label="t('arrowloop.at')" :hint="t('arrowloop.atTip')"><TextField id="al-time" v-model="st.at" maxlength="5" width="short" mono /></FieldRow>
    </SubCard>
  </HouseBody>
</template>
