<script setup lang="ts">
// The tags of one file or several: the x on a tag takes it away, a grey one sets it, Enter adds a new one.
import { FieldRow, SubCard, TextField } from '@glimstone/vue';
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { G } from '@/core/glyphs';
import { cancelBtn, type WinEntry } from '@/core/windows';
import { byText, t } from '@/i18n';
import { type Labelled, useLabels } from '@/stores/labels';
import { stepFoot } from '@/features/config/shared';
import HouseBody from '@/ui/house/HouseBody.vue';
import { scene } from '@/ui/house/scenes';

const props = defineProps<{ win: WinEntry; sel: Labelled[]; folder: string; close?: () => void }>();
const art = scene('tagedit');
const labels = useLabels();
const all = labels.tags.map((x) => x.name);
const has = (tag: string) => props.sel.every((k) => (labels.of(k, props.folder).tags || []).includes(tag));
const picked = reactive(new Set<string>());
// The tags the selection already carries are ticked once its folders' labels have arrived.
const loaded = () => props.sel.every((k) => labels.inFolder(k.at || props.folder) !== null);
const stop = watch(loaded, (ok) => {
  if (!ok) return;
  all.filter(has).forEach((tag) => picked.add(tag));
  queueMicrotask(() => stop());
}, { immediate: true });
const fresh = ref('');
const others = computed(() => all.filter((x) => !picked.has(x)));
const chosen = computed(() => [...picked].sort(byText));

function add() {
  const v = fresh.value.trim().replace(/^#/, '');
  if (!v) return;
  picked.add(v);
  fresh.value = '';
}
onMounted(() => stepFoot(props.win, [cancelBtn(), { label: t('labels.take'), g: 'IconCheck', primary: true, run: () => { labels.set(props.sel, props.folder, { tags: [...picked] }); } }]));
</script>

<template>
  <HouseBody :head="win.title" :art="art" layout="form" :close="close">
    <SubCard>
      <FieldRow :label="t('labels.tag')" :hint="t('labels.tagTip')"><TextField id="newtag" v-model="fresh" :placeholder="t('labels.tagPh')" autocomplete="off" width="medium" @keydown.enter.prevent="add" /></FieldRow>
      <div id="tags" class="tagchips">
        <span v-for="tag in chosen" :key="'on' + tag" class="tagchip on">#{{ tag }}<button class="x" :data-untag="tag" :data-tip="t('labels.untag')" :aria-label="t('labels.removeName', { name: tag })" @click="picked.delete(tag)"><G n="IconClose" /></button></span>
        <button v-for="tag in others" :key="tag" class="tagchip" :data-tag="tag" :data-tip="t('labels.addTag')" @click="picked.add(tag)">#{{ tag }}</button>
      </div>
    </SubCard>
  </HouseBody>
</template>
