<script setup lang="ts">
// How to put CannonCommander on the home screen or the taskbar, with the way of the browser at hand first in mind.
import { Pill, SubCard } from '@glimstone/vue';
import { G } from '@/core/glyphs';
import { t } from '@/i18n';
import HouseBody from '@/ui/house/HouseBody.vue';
import { scene } from '@/ui/house/scenes';

const WAYS = [['chrome', 'IconBrowser'], ['android', 'IconPhone'], ['ios', 'IconPhone'], ['firefox', 'IconBrowser']] as const;
const mine = () => {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) ? 'ios' : /Firefox/.test(ua) ? 'firefox' : /Android/.test(ua) ? 'android' : 'chrome';
};
const at = mine();
defineProps<{ close?: () => void }>();
const art = scene('install');
</script>

<template>
  <HouseBody :head="t('install.head')" :sub="t('install.intro')" :art="art" layout="form" :close="close">
    <SubCard :title="t('install.how')">
      <div v-for="[id, g] in WAYS" :key="id" class="in-way" :class="{ cur: id === at }"><G :n="g" /><div><b>{{ t(`install.ways.${id}.head`) }}</b><Pill v-if="id === at">{{ t('install.yours') }}</Pill><div class="muted">{{ t(`install.ways.${id}.how`) }}</div></div></div>
    </SubCard>
  </HouseBody>
</template>
