<script setup lang="ts">
// Quick look: the file under the cursor large, without leaving the list, as on a Mac. It floats over the panels
// without covering them, so a click on another row brings that file in.
import { IconButton } from '@glimstone/vue';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { glyphComponent } from '@/core/glyphs';
import { prefs, setPref } from '@/core/prefs';
import { viewKind } from '@/features/viewer/kinds';
import Preview from '@/features/viewer/Preview.vue';
import { t } from '@/i18n';
import { usePanels } from '@/stores/panels';
import { type Box, EDGES, type Edge, fit, grown, look, moved, resized, within } from './state';

const F = usePanels();
const k = computed(() => (look.open ? F.cursorEntry() : undefined));
const folder = computed(() => k.value?.at || F.T().path);
const count = computed(() => t('quicklook.of', { i: F.T().cursor + 1, n: F.entries().length }));
const kind = computed(() => k.value && viewKind(k.value));
const media = computed(() => kind.value === 'img' || kind.value === 'video');

function roomNow(): Box {
  const top = document.querySelector('.glim-window-bar')?.getBoundingClientRect().bottom ?? 0;
  return { x: 0, y: top, w: innerWidth, h: innerHeight - top };
}
function firstBox(r: Box): Box {
  const w = Math.min(896, r.w - 32), h = Math.min(w * 0.75, r.h - 32);
  return { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h };
}
const room = ref(roomNow());
// The size and place someone gave the window. A picture or film is fitted into it in its own shape.
const chosen = ref<Box>(firstBox(room.value));
const ratio = ref(0);
watch(() => look.open, (open) => {
  if (!open) return;
  room.value = roomNow();
  chosen.value = (prefs.quickBox as Box | undefined) ?? firstBox(room.value);
}, { immediate: true });
watch(media, (m) => { if (!m) ratio.value = 0; });

// The height everything else needs: its content and the room the head and the padding take.
const body = ref<HTMLElement | null>(null);
const need = ref(0);
const sizer = new ResizeObserver(() => {
  const b = body.value, c = b?.querySelector<HTMLElement>(':scope > .cv-compact');
  if (!b || !c) return;
  const s = getComputedStyle(b);
  need.value = c.offsetHeight + parseFloat(s.paddingTop) + parseFloat(s.paddingBottom);
});
watch([k, body], () => {
  sizer.disconnect();
  const c = body.value?.querySelector(':scope > .cv-compact');
  if (c) sizer.observe(c);
}, { flush: 'post' });
const sized = computed(() => !media.value && need.value > 0);
const edges = computed(() => (sized.value ? EDGES.filter((e) => e !== 'n' && e !== 's') : EDGES));

const box = computed(() => (ratio.value ? fit(chosen.value, ratio.value, room.value) : sized.value ? grown(chosen.value, need.value, room.value) : within(chosen.value, room.value)));
const style = computed(() => ({ left: `${box.value.x}px`, top: `${box.value.y}px`, width: `${box.value.w}px`, height: `${box.value.h}px` }));

function measure(e: Event) {
  const el = e.target;
  if (!media.value) return;
  const [w, h] = el instanceof HTMLVideoElement ? [el.videoWidth, el.videoHeight] : el instanceof HTMLImageElement ? [el.naturalWidth, el.naturalHeight] : [0, 0];
  if (w && h) ratio.value = w / h;
}

// A press that travels less than this is a click, such as play on a film.
const SLOP = 3;
let dragged = false;
const round = (b: Box) => ({ x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) });

// A picture or film moves from anywhere on it, everything else from its head, so text can still be selected.
function drag(e: PointerEvent, edge?: Edge) {
  dragged = false;
  const at = e.target as Element;
  if (e.button !== 0 || (!edge && (at.closest('button, a, input, [role="slider"], .cv-vbar, .cv-details') || !(media.value || at.closest('.ql-head'))))) return;
  e.preventDefault();
  const start = box.value, size = chosen.value, x0 = e.clientX, y0 = e.clientY;
  let going = false;
  const move = (ev: PointerEvent) => {
    const dx = ev.clientX - x0, dy = ev.clientY - y0;
    if (!going && !edge && Math.hypot(dx, dy) < SLOP) return;
    going = true;
    if (edge) chosen.value = resized(start, edge, dx, sized.value ? 0 : dy, ratio.value, room.value);
    else {
      const b = moved(start, dx, dy, room.value);
      chosen.value = { ...size, x: b.x + (b.w - size.w) / 2, y: b.y + (b.h - size.h) / 2 };
    }
  };
  const up = () => {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', up);
    if (!going) return;
    dragged = true;
    setTimeout(() => { dragged = false; });
    setPref('quickBox', round(chosen.value));
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
}

// The click that ends a drag would start or stop the film underneath.
function afterDrag(e: MouseEvent) {
  if (dragged) e.stopPropagation();
  dragged = false;
}

const fresh = () => { room.value = roomNow(); };
onMounted(() => addEventListener('resize', fresh));
onBeforeUnmount(() => {
  removeEventListener('resize', fresh);
  sizer.disconnect();
});
</script>

<template>
  <div v-if="look.open && k" class="ql" :class="{ media, 'with-info': !!prefs.quickInfo }" :style="style" role="dialog" :aria-label="t('quicklook.title')" @pointerdown="drag($event)" @click.capture="afterDrag">
    <div class="ql-head">
      <span class="ql-name">{{ k.name }}</span><span class="ql-count glim-num">{{ count }}</span>
      <IconButton :tip="t('core.close')" :glyph="glyphComponent('IconClose')" @click="look.open = false" />
    </div>
    <div ref="body" class="ql-body" @load.capture="measure" @loadedmetadata.capture="measure"><Preview :key="folder + '/' + k.name" :n="k" :folder="folder" autoplay /></div>
    <i v-for="e in edges" :key="e" class="ql-edge" :data-edge="e" @pointerdown.stop="drag($event, e)"></i>
  </div>
</template>
