<script setup lang="ts">
// Hochladen: the way from this device to the folder, which fills as the files go up, and a row per file. Files dropped
// anywhere on the window join the queue.
import { GlyphTile, IconButton, Pill, ProgressBar } from '@glimstone/vue';
import { computed, ref } from 'vue';
import { fmtSize } from '@/core/format';
import { glyphComponent, glyphOf } from '@/core/glyphs';
import { headOf, pctOf, phaseOf, placeName } from '@/features/jobs/label';
import { plural, t } from '@/i18n';
import { useJobs } from '@/stores/jobs';
import HouseBody, { type Route } from '@/ui/house/HouseBody.vue';
import { addFiles, cancelItem, pauseItem, Up, type UpItem } from './queue';

const props = defineProps<{ st: { path: string; job: string }; route: Route; close?: () => void }>();
const jobs = useJobs();
const over = ref(false);

const j = computed(() => (props.st.job ? jobs.find(props.st.job) : undefined));
const items = computed(() => Up.items.filter((i) => i.batch === props.st.job).reverse());
const open = (i: UpItem) => ['waiting', 'running', 'paused'].includes(i.state);
const stateOf = (i: UpItem) => (i.state === 'running' ? `${Math.floor((i.loaded / (i.size || 1)) * 100)} %` : t(`upload.state.${i.state}`));

// Files that did not arrive make the whole upload one to send again, even when others got through.
const shown = computed(() => (j.value?.state === 'done' && j.value.failedItems ? { ...j.value, state: 'failed' as const } : j.value));
const head = computed(() => (shown.value ? headOf(shown.value) : t('upload.head', { folder: placeName(props.st.path) })));
const sub = computed(() => {
  const x = shown.value;
  if (!x) return t('upload.dropSub');
  if (x.state === 'failed') return plural(x.failedItems, 'upload.retryHint');
  if (x.state === 'done' || x.state === 'cancelled') return undefined;
  return t('upload.bytes', { done: fmtSize(x.doneBytes) || '0 B', total: fmtSize(x.totalBytes) || '0 B' });
});

function picked(e: Event) {
  const input = e.target as HTMLInputElement;
  if (input.files) void addFiles([...input.files], props.st.path);
  input.value = '';
}
function dropped(e: DragEvent) {
  over.value = false;
  if (e.dataTransfer?.files.length) void addFiles([...e.dataTransfer.files], props.st.path);
}
</script>

<template>
  <div id="cu-drop" class="cu-drop" :class="{ over }" @dragover.prevent.stop="over = true" @dragleave="over = false" @drop.prevent.stop="dropped">
    <HouseBody :head="head" :sub="sub" :route="route" :phase="shown ? phaseOf(shown) : 'ask'" :pct="shown ? pctOf(shown) : 0" :close="close">
      <div v-if="items.length" class="house-list">
        <div v-for="i in items" :key="i.id" class="cu-row" :class="{ done: i.state === 'done' }" :data-id="i.id">
          <GlyphTile :glyph="glyphComponent(glyphOf({ name: i.name }))" /><span class="t">{{ i.name }}</span>
          <span v-if="i.state === 'done'" class="cu-ok"><i></i>{{ t('upload.state.done') }}</span>
          <Pill v-else-if="!open(i)">{{ t(`upload.state.${i.state}`) }}</Pill>
          <template v-else><ProgressBar class="bar" :value="i.loaded / (i.size || 1)" :label="i.name" :paused="i.state === 'paused'" /><Pill class="glim-num">{{ stateOf(i) }}</Pill></template>
          <span class="cu-acts">
            <template v-if="open(i)">
              <IconButton :tip="i.state === 'paused' ? t('upload.resume') : t('upload.pause')" :glyph="glyphComponent(i.state === 'paused' ? 'IconPlay' : 'IconPause')" data-up="pause" @click="pauseItem(i)" />
              <IconButton :tip="t('upload.cancel')" :glyph="glyphComponent('IconStop')" data-up="cancel" @click="cancelItem(i)" />
            </template>
          </span>
        </div>
      </div>
    </HouseBody>
    <input id="cu-in" type="file" multiple hidden @change="picked"><input id="cu-din" type="file" webkitdirectory hidden @change="picked">
  </div>
</template>
