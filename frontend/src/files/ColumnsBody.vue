<script setup lang="ts">
// The column window: every column under its group, a search over them, and the choice applied together.
import { Checkbox, EmptyState, SubCard, TextField } from '@glimstone/vue';
import { computed, ref } from 'vue';
import { t } from '@/i18n';
import { COLUMN_GROUPS, columnLabel, columnsOf } from './columns';
import { emptyArt } from '@/ui/art/empty';
import HouseBody from '@/ui/house/HouseBody.vue';
import { scene } from '@/ui/house/scenes';

const props = defineProps<{ on: Set<string>; close?: () => void }>();
const art = scene('columns');
const q = ref('');
const groups = computed(() => {
  const needle = q.value.trim().toLowerCase();
  return COLUMN_GROUPS.map(([id]) => {
    const name = t(`columnGroups.${id}`);
    const hit = name.toLowerCase().includes(needle);
    return { id, name, cols: columnsOf(id).filter((c) => !needle || hit || columnLabel(c.id).toLowerCase().includes(needle)) };
  }).filter((g) => g.cols.length);
});
const flip = (id: string) => (props.on.has(id) ? props.on.delete(id) : props.on.add(id));
</script>

<template>
  <HouseBody :head="t('files.columnsTitle')" :sub="t('files.columnsSub')" :art="art" layout="form" :close="close">
    <TextField id="col-q" v-model="q" type="search" :placeholder="t('files.columnsSearch')" autocomplete="off" width="grow" />
    <SubCard>
      <div class="col-cols">
        <section v-for="gr in groups" :key="gr.id" class="col-group" data-colgroup>
          <div class="glim-eyebrow">{{ gr.name }}</div>
          <Checkbox v-for="c in gr.cols" :key="c.id" class="col-check" :data-col="c.id" :label="columnLabel(c.id)" :disabled="c.fixed" :model-value="on.has(c.id)" @update:model-value="flip(c.id)" />
        </section>
      </div>
      <EmptyState v-if="!groups.length" id="col-none" nested :glyph="emptyArt('search')" :title="t('files.columnsNone')" />
    </SubCard>
  </HouseBody>
</template>
