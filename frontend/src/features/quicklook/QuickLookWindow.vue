<script setup lang="ts">
// The quick look in a window of its own in the desktop app. The app's window says what it shows and takes its keys;
// this page shows the file, moves and pulls the window through the system, and tells the app the file's shape, which
// the app fits the window to. A pinned window keeps its file and answers for itself, and the next look opens in a new
// window beside it.
import { IconButton } from '@glimstone/vue';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { call, json } from '@/api/client';
import { glyphComponent } from '@/core/glyphs';
import { typing } from '@/core/keyboard';
import { prefs } from '@/core/prefs';
import { viewKind } from '@/features/viewer/kinds';
import Preview from '@/features/viewer/Preview.vue';
import { t } from '@/i18n';
import { frame, resizeFromEdges } from '@/shell/frame';
import { type FromLook, openChannel, type Shown, type ToLook } from './bridge';
import { lookKey } from './keys';
import { useShape } from './shape';
import { useZoom } from './zoom';

const shown = ref<Shown | null>(null);
const pinned = ref(false);
// A pinned window stays on top by its own choice, and the others as the setting says.
const ownTop = ref(false);
const top = computed(() => (pinned.value ? ownTop.value : !!prefs.quickTop));
const k = computed(() => shown.value?.file);
const count = computed(() => shown.value && t('quicklook.of', { i: shown.value.i, n: shown.value.n }));
const kind = computed(() => k.value && viewKind(k.value));
const media = computed(() => kind.value === 'img' || kind.value === 'video');
const web = computed(() => kind.value === 'web');
const { ratio, paged, measure, size, body, need, around, song } = useShape(k, media);
const { zoom, zoomBy, unzoom, pan } = useZoom(body, k);
// Ctrl on the wheel zooms, as on a browser page. The wheel alone scrolls, and where nothing is left to scroll it walks
// on through the folder. A file scrolled to its end waits for a pause in the wheel first, so a long turn of it does not
// run on into the next file, and a turn walks at most one file per WALK.
const zoomable = computed(() => kind.value === 'img' || (!media.value && !song.value && !web.value));
const WALK = 180, PAUSE = 250;
let walked = -Infinity, scrolled = -Infinity;
function wheel(e: WheelEvent) {
  if (e.ctrlKey) {
    if (!zoomable.value) return;
    e.preventDefault();
    zoomBy(e);
    return;
  }
  const b = body.value;
  if (pinned.value || !e.deltaY || !b) return;
  const down = e.deltaY > 0;
  if (down ? b.scrollHeight - b.clientHeight - b.scrollTop > 1 : b.scrollTop > 0) {
    scrolled = e.timeStamp;
    return;
  }
  e.preventDefault();
  if (e.timeStamp - scrolled < PAUSE || e.timeStamp - walked < WALK) return;
  walked = e.timeStamp;
  say({ type: 'key', key: down ? 'ArrowDown' : 'ArrowUp' });
}

const channel = openChannel();
const say = (m: FromLook) => channel.postMessage(m);
channel.onmessage = ({ data }: MessageEvent<ToLook>) => {
  if (!pinned.value) shown.value = data.type === 'show' ? data : null;
};
watch(top, (on) => frame.send(`quicklook:top:${on ? 'on' : 'off'}`), { immediate: true });

function pin() {
  if (pinned.value) {
    pinned.value = false;
    frame.send('quicklook:unpin');
    return;
  }
  ownTop.value = !!prefs.quickTop;
  pinned.value = true;
  say({ type: 'pin' });
}

function toggleTop() {
  if (pinned.value) ownTop.value = !ownTop.value;
  else say({ type: 'top' });
}

const close = () => (pinned.value ? frame.send('quicklook:close') : say({ type: 'close' }));

// A picture or film waits for its first frame. The app shows the window after a moment anyway. A zoomed text keeps
// its window, however tall it grows.
const shape = computed(() => (ratio.value ? { ratio: ratio.value, need: 0, width: size.value.w, height: size.value.h } : !media.value && need.value && { ratio: 0, need: need.value, ...(song.value && around.value) }));
let told = '';
watch([shown, shape, zoom], ([s, sh, z]) => {
  if (!s) told = '';
  if (!s || !sh || pinned.value || z > 1 || JSON.stringify(sh) === told) return;
  told = JSON.stringify(sh);
  void call('/window/quicklook/shape', json('PUT', sh)).catch(() => {});
});

// A press that travels less than this is a click, such as play on a film.
const SLOP = 3;

// A picture or film moves from anywhere on it, everything else from its head, so text can still be selected. Once the
// press travels, the system moves the window. A zoomed picture moves inside it instead.
function press(e: PointerEvent) {
  const at = e.target as Element;
  if (e.button !== 0 || at.closest('button, a, input, [role="slider"], .cv-vbar, .cv-details') || !(media.value || at.closest('.ql-head'))) return;
  e.preventDefault();
  if (zoom.value > 1 && !at.closest('.ql-head')) return pan(e);
  const x0 = e.clientX, y0 = e.clientY;
  const move = (ev: PointerEvent) => {
    if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < SLOP) return;
    done();
    frame.drag();
  };
  const done = () => {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', done);
    removeEventListener('pointercancel', done);
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', done);
  addEventListener('pointercancel', done);
}

// A double click on the name bar gives back the size and place the window first had, as on a window's title.
function reset(e: MouseEvent) {
  if (pinned.value || (e.target as Element).closest('button')) return;
  void call('/window/quicklook/reset', { method: 'POST' }).catch(() => {});
}

function onKey(e: KeyboardEvent) {
  if (!shown.value || typing(e.target) || !lookKey(e.key)) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (!pinned.value) say({ type: 'key', key: e.key });
  else if (e.key === ' ' || e.key === 'Escape') close();
  else if (e.key.toLowerCase() === 'i') shown.value = { ...shown.value, info: !shown.value.info };
}

let edges = () => {};
onMounted(() => {
  addEventListener('keydown', onKey, true);
  edges = resizeFromEdges((edge) => !song.value || edge === 'n' || edge === 's');
  say({ type: 'hello' });
});
onBeforeUnmount(() => {
  removeEventListener('keydown', onKey, true);
  edges();
  channel.close();
});
</script>

<template>
  <div v-if="k" class="ql windowed" :class="{ media, web, paged, song, zoomed: zoom > 1, 'with-info': shown?.info }" :style="{ ...(paged && { '--ql-page': ratio }), ...(zoom > 1 && { '--ql-zoom': zoom }) }" role="dialog" :aria-label="t('quicklook.title')" @pointerdown="press">
    <div class="ql-head" @dblclick="reset">
      <span class="ql-name">{{ k.name }}</span><span class="ql-count glim-num">{{ count }}</span>
      <IconButton v-if="zoom > 1" class="ql-zoom" :tip="t('quicklook.unzoom', { n: Math.round(zoom * 100) })" :glyph="glyphComponent('IconResetArrow')" @click="unzoom" />
      <IconButton class="ql-pin" :tip="pinned ? t('quicklook.unpin') : t('quicklook.pin')" :glyph="glyphComponent('IconPin')" :pressed="pinned" @click="pin" />
      <IconButton class="ql-top" :tip="t('quicklook.onTop')" :glyph="glyphComponent('IconOnTop')" :pressed="top" @click="toggleTop" />
      <IconButton class="ql-close" :tip="t('core.close')" :glyph="glyphComponent('IconClose')" @click="close" />
    </div>
    <div ref="body" class="ql-body" @load.capture="measure" @loadedmetadata.capture="measure" @wheel="wheel"><Preview :key="shown!.folder + '/' + k.name" :n="k" :folder="shown!.folder" autoplay /></div>
  </div>
</template>
