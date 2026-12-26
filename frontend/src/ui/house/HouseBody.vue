<script setup lang="ts">
// The body of a house window: a picture of what will happen above the question, and below it whatever the window
// asks for. A route window shows where things come from and where they go, and its way fills as the job runs.
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type { PathUser } from '@/api/usedby';
import { glyphComponent } from '@/core/glyphs';
import { dial, moving } from '@/core/motion';
import { t } from '@/i18n';
import InUse from '@/features/usedby/InUse.vue';
import { broke, flier, full as noRoom, seal } from './scenes';
import './house.css';

export type Phase = 'ask' | 'running' | 'paused' | 'done' | 'failed';
export interface Route { from: string; to: string; fromLabel: string; toLabel: string }

defineOptions({ inheritAttrs: false });
const props = withDefaults(defineProps<{
  head: string;
  sub?: string;
  art?: string;
  route?: Route;
  phase?: Phase;
  pct?: number;
  // The goal has no room left for what would go there.
  full?: boolean;
  // A move leaves its source behind, so the source fades while the job runs.
  leaving?: boolean;
  layout?: 'scene' | 'route' | 'name' | 'choice' | 'warn' | 'form';
  // The containers and VMs that would lose what the window moves, renames or deletes.
  users?: PathUser[];
  close?: () => void;
}>(), { phase: 'ask', pct: 0, layout: 'scene' });

const X = glyphComponent('IconClose');
// Every picture carries fresh ids, so drawing one again replays its entrance. Held here, a picture is drawn again
// only when what it shows changes, not on every tick of a running job.
const marks = { seal: seal(), broke: broke(), full: noRoom(), flier: flier() };
const way = computed(() => `--pct: ${props.phase === 'ask' ? 0 : props.pct}%`);

// Sheets fly while the job runs, fewer on a calmer level and none where motion is off.
const flights = ref<number[]>([]);
let next = 0;
let launcher: ReturnType<typeof setTimeout> | undefined;
function launch() {
  const gap = moving() ? dial('--motion-fly-gap') : 0;
  if (props.phase === 'running' && gap && flights.value.length < 3) flights.value.push(next++);
  launcher = setTimeout(launch, (gap || 1) * 1000);
}
if (props.route) launch();
watch(() => props.phase, (p) => { if (p !== 'running' && p !== 'paused') flights.value = []; });

const goal = ref<HTMLElement | null>(null);
function land(f: number) {
  flights.value = flights.value.filter((x) => x !== f);
  const el = goal.value;
  if (!el) return;
  el.classList.remove('house-caught');
  void el.offsetWidth;
  el.classList.add('house-caught');
}
const settle = () => goal.value?.classList.remove('house-caught');
onBeforeUnmount(() => clearTimeout(launcher));
</script>

<template>
  <div class="house" :class="[`house--${route ? 'route' : layout}`, `house-ph-${phase}`]">
    <button v-if="close" class="house-x" type="button" :aria-label="t('core.close')" @click="close()"><component :is="X" /></button>
    <div class="house-stage" aria-hidden="true">
      <slot name="stage">
        <div v-if="route" class="house-route" :class="{ moving: phase === 'running', paused: phase === 'paused' }">
          <figure class="house-end">
            <span class="house-tile" :class="{ 'house-tile--leaving': leaving && phase !== 'ask' }" v-html="route.from"></span>
            <figcaption>{{ route.fromLabel }}</figcaption>
          </figure>
          <div class="house-lane">
            <span class="house-track"></span>
            <span class="house-fill" :style="way"></span>
            <span v-if="phase === 'failed'" class="house-break" :style="`--pct: ${pct}%`" v-html="marks.broke"></span>
            <span v-for="f in flights" :key="f" class="house-flight" @animationend.self="land(f)"><span class="house-flier" v-html="marks.flier"></span></span>
          </div>
          <figure class="house-end">
            <span ref="goal" class="house-tile" @animationend.self="settle">
              <span class="house-pic" v-html="route.to"></span>
              <span v-if="full" class="house-pic" v-html="marks.full"></span>
              <span v-if="phase === 'done'" class="house-pic" v-html="marks.seal"></span>
            </span>
            <figcaption>{{ route.toLabel }}</figcaption>
          </figure>
        </div>
        <span v-else-if="art" class="house-solo" v-html="art"></span>
      </slot>
    </div>
    <div class="house-main">
      <h3 class="house-head">{{ head }}</h3>
      <p v-if="sub" class="house-sub">{{ sub }}</p>
      <InUse v-if="users" :users="users" />
      <slot />
    </div>
  </div>
</template>
