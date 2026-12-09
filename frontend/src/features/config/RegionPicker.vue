<script setup lang="ts">
import { Select } from '@glimstone/vue/Select';
import { computed, type FunctionalComponent, h, onMounted } from 'vue';
import { twice } from '@/core/lazy';
import { prefs, setPref } from '@/core/prefs';
import { language, regionLocale, setRegion } from '@/i18n';
import { COUNTRIES } from '@/i18n/countries';
import { c } from './shared';

onMounted(() => twice(() => import('@/i18n/flags.css'))().catch(() => {}));

const region = computed({
  get: () => (prefs.region as string) ?? '',
  set: (v: string) => {
    setPref('region', v);
    setRegion(v);
  },
});
const flag = (code: string): FunctionalComponent => () => h('span', { class: `fi fi-${code.toLowerCase()}` });
const options = computed(() => {
  const names = new Intl.DisplayNames([language()], { type: 'region' });
  const found = new Intl.Locale(regionLocale(language(), '')).maximize().region ?? '';
  const countries = COUNTRIES.map((code) => ({ value: code, label: names.of(code) ?? code, glyph: flag(code) }));
  countries.sort((a, b) => a.label.localeCompare(b.label, language()));
  const auto = { value: '', label: c('look.regionAuto', { region: names.of(found) ?? found }), glyph: found ? flag(found) : undefined };
  return [auto, ...countries];
});
</script>

<template>
  <Select v-model="region" class="a-region" list-id="a-regions" :options="options" />
</template>
