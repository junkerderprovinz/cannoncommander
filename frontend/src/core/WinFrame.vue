<script setup lang="ts">
// One window of the stack, drawn by GlimStone's Window. A locked window ignores Escape and a click beside it.
import { windowFocusTarget } from '@glimstone/core';
import { Window, type WindowAction } from '@glimstone/vue';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { t } from '@/i18n';
import '@/ui/house/house.css';
import { glyphComponent } from './glyphs';
import { type FootButton, isWayOut, type WinEntry } from './windows';

const props = defineProps<{ w: WinEntry }>();
const frame = ref<InstanceType<typeof Window> | null>(null);
// The button waiting for its second click, which forgets the question when that click does not come.
const armed = ref<number | null>(null);
// The answered button keeps its question and turns busy until the window moves on or closes.
const answered = ref<number | null>(null);
let calm: ReturnType<typeof setTimeout> | undefined;
watch(() => props.w.foot, () => {
  armed.value = null;
  answered.value = null;
});

// Window counts its start slot once, at mount, so a body that brings one later says so through the text instead.
const start = computed(() => props.w.foot.find((f) => f.start !== undefined)?.start);
const actions = computed<WindowAction[]>(() => props.w.foot.flatMap((f, k) => (f.start !== undefined ? [] : [{
  label: armed.value === k && f.sure ? f.sure : f.label!,
  labelKey: null,
  glyph: f.g ? glyphComponent(f.g) : undefined,
  primary: f.primary,
  disabled: f.disabled,
  busy: f.busy || answered.value === k,
  wayOut: isWayOut(f),
  attrs: {
    ...f.attrs,
    'data-f': String(k),
    ...(f.tone ? { 'data-tone': f.tone } : {}),
    ...(armed.value === k ? { class: 'glim-confirm-button glim-confirm-button--armed' } : {}),
  },
  onClick: () => { press(f, k); return false as const; },
}])));
const text = computed(() => ({ cancel: t('core.cancel'), close: t('core.close') }));
const bar = computed(() => props.w.house === 'tool' || props.w.house === 'view');
const X = glyphComponent('IconClose');

function press(f: FootButton, k: number) {
  if (answered.value !== null) return;
  clearTimeout(calm);
  if (f.sure && armed.value === k) {
    answered.value = k;
    if (!f.run || f.run(props.w.el!) !== false) props.w.close();
    return;
  }
  if (f.sure) {
    disarm();
    armed.value = k;
    f.onArm?.(true);
    calm = setTimeout(disarm, 4000);
    return;
  }
  disarm();
  if (!f.run || f.run(props.w.el!) !== false) props.w.close();
}
function disarm() {
  if (armed.value === null) return;
  props.w.foot[armed.value]?.onArm?.(false);
  armed.value = null;
}
function asked() {
  if (!props.w.locked) props.w.close();
}
// The corner leaves as the foot's own way out does, so a window that asks before it closes asks here too.
function leave() {
  const k = props.w.foot.findIndex((f) => f.start === undefined && isWayOut(f));
  if (k < 0) asked();
  else press(props.w.foot[k]!, k);
}

onMounted(() => {
  const card = frame.value!.card!;
  props.w.el = card.parentElement;
  props.w.onOpen?.(props.w.el!, props.w.close);
  // A body that fills in the foot as it mounts has no buttons yet when Window looks for the one to focus.
  setTimeout(() => windowFocusTarget(card)?.focus(), 0);
});
onBeforeUnmount(() => clearTimeout(calm));
</script>

<template>
  <Window ref="frame" class="win" :class="[w.cls, w.house && ['win-house', `win-house--${w.house}`]]" :title="w.title" :actions="actions" :start="w.startBody ? ' ' : start" :size="w.full ? 'full' : w.wide ? 'wide' : 'normal'" :close-on-backdrop="w.closeOnBackdrop !== false" :text="text" @close="asked">
    <template v-if="w.startBody" #start><component :is="w.startBody" v-bind="w.props" :win="w" /></template>
    <template v-if="w.dot" #title>{{ w.title }}<i class="ce-dot" :aria-label="w.dot"></i></template>
    <header v-if="bar" class="house-bar">
      <h3 class="house-head" aria-hidden="true">{{ w.title }}<i v-if="w.dot" class="house-dot"></i></h3>
      <button class="house-x" type="button" :aria-label="t('core.close')" @click="leave"><component :is="X" /></button>
    </header>
    <div v-if="typeof w.body === 'string'" v-html="w.body"></div>
    <component :is="w.body" v-else v-bind="w.props" :close="w.close" :win="w" />
  </Window>
</template>
