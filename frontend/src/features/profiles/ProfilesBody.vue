<script setup lang="ts">
// The saved layouts with a button to load or drop each, and the name for the one to save next.
import { Button, ConfirmButton, FieldRow, SubCard, TextField } from '@glimstone/vue';
import type { Profile } from '@/api/tools';
import { G } from '@/core/glyphs';
import { split } from '@/files/paths';
import { t } from '@/i18n';
import HouseBody from '@/ui/house/HouseBody.vue';
import { scene } from '@/ui/house/scenes';
import { confirmWords } from '@/ui/kit';

defineProps<{ st: { list: Profile[]; name: string }; load: (p: Profile) => void; drop: (p: Profile) => void; close?: () => void }>();
const art = scene('profiles');
const tabsOf = (p: Profile) => p.panels.map((x) => x.tabs.map((path) => split(path).pop() || t('files.server')).join(', ')).join(' | ');
const enter = (e: KeyboardEvent) => (e.target as Element).closest('.win')?.querySelector<HTMLElement>('.glim-modal-foot .glim-btn--accent')?.click();
</script>

<template>
  <HouseBody :head="t('profiles.title')" :sub="t('profiles.sub')" :art="art" layout="form" :close="close">
    <SubCard :title="t('profiles.saved')">
      <template v-if="st.list.length">
        <FieldRow v-for="p in st.list" :key="p.id" :label="p.name">
          <template #label><span class="pf-name"><G n="IconDashboard" /><b>{{ p.name }}</b><small>{{ tabsOf(p) }}</small></span></template>
          <Button :label="t('profiles.load')" label-key="IconUpload" :data-pload="p.id" @click="load(p)" />
          <ConfirmButton :label="t('profiles.delete')" label-key="IconTrash" compact :text="confirmWords()" :data-pdel="p.id" @confirm="drop(p)" />
        </FieldRow>
      </template>
      <div v-else class="muted">{{ t('profiles.none') }}</div>
    </SubCard>
    <SubCard>
      <FieldRow :label="t('profiles.name')" :hint="t('profiles.hint')"><TextField id="pname" v-model="st.name" :placeholder="t('profiles.placeholder')" autocomplete="off" width="medium" @keydown.enter="enter" /></FieldRow>
    </SubCard>
  </HouseBody>
</template>
