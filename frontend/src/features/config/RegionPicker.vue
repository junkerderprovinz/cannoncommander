<script setup lang="ts">
import { Select } from '@glimstone/vue/Select';
import { computed, type FunctionalComponent, h } from 'vue';
import { prefs, setPref } from '@/core/prefs';
import { language, regionLocale, setRegion } from '@/i18n';
import { c } from './shared';

// Every country ISO 3166 lists, so dates and numbers can follow any of them whatever the language.
const COUNTRIES = (
  'AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO ' +
  'CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN ' +
  'HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH ' +
  'MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO ' +
  'RS RU RW SA SB SC SD SE SG SH SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC ' +
  'VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'
).split(' ');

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
