<script lang="ts">
// The last page stays open when the settings come back without one named, as the gear button does.
const remembered: { id?: string } = {};
</script>

<script setup lang="ts">
// Settings: GlimStone's SettingsNav beside the page, tiles in the person's order with cards and a list in groups
// without them. A phone shows the list and the page in turn, and the empty name stands for the list alone.
import { componentText } from '@glimstone/core';
import { Card, SettingsNav } from '@glimstone/vue';
import { computed, onMounted, onUpdated, ref, watch } from 'vue';
import { prefs, setPref } from '@/core/prefs';
import { go, orderedTabs, settingsShown, settingsTabs } from '@/core/views';
import { language, t } from '@/i18n';
import { settingsGroups } from './settingsGroups';

const LIST = '';
const props = defineProps<{ arg?: unknown }>();
const tabs = computed(() => settingsTabs.filter((x) => !x.hidden?.()));
// A link to a page left out here opens Allgemein.
const cur = computed(() => {
  const want = props.arg === LIST ? remembered.id : (props.arg ?? remembered.id);
  const left = settingsTabs.some((x) => x.id === want && x.hidden?.());
  return tabs.value.find((x) => x.id === (left ? 'general' : want)) ?? tabs.value[0];
});
const open = computed(() => (props.arg === LIST ? null : (cur.value?.id ?? null)));
watch(open, (id) => {
  if (id) remembered.id = id;
  settingsShown.id = id ?? '';
}, { immediate: true });

// Every page names itself in a bubble, which is all that names it while the tiles show their glyphs alone.
const nav = ref<{ $el: HTMLElement }>();
const tip = () => nav.value?.$el.querySelectorAll<HTMLElement>('.glim-settings-nav :is(a, button)').forEach((el) => { el.dataset.tip = el.textContent?.trim() ?? ''; });
onMounted(tip);
onUpdated(tip);

// The page slides in from the side of the tile picked, from the trailing side for one further down.
const dir = ref(1);
watch(() => cur.value?.id, (id, was) => {
  const ids = orderedTabs(tabs.value).map((x) => x.id);
  if (id && was) dir.value = Math.sign(ids.indexOf(id) - ids.indexOf(was)) || 1;
});
</script>

<template>
  <div v-if="!cur" class="page-inner">
    <Card :title="t('settings.title')"><p class="muted">{{ t('settings.none') }}</p></Card>
  </div>
  <SettingsNav v-else ref="nav" class="settings" :groups="settingsGroups()" :model-value="open" :label="t('settings.title')" :order="prefs.tabOrder"
    :text="componentText(language()).settingsNav" @update:model-value="(id) => go('settings', id ?? LIST)" @reorder="(ids) => setPref('tabOrder', ids)">
    <div id="settings-col" :key="cur.id" class="settings-col glim-tab-slide" :style="{ '--tab-dir': dir }"><component :is="cur.component" /></div>
  </SettingsNav>
</template>
