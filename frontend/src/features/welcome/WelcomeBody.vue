<script setup lang="ts">
// The greeting: the logo arrives and its cannons fire once, then the ways to lay out the app come in as cards. A card
// takes effect on the pick, from the pointer or from the arrow keys, and Enter also closes the window.
import { nextTick, ref } from 'vue';
import { glyphComponent } from '@/core/glyphs';
import { t } from '@/i18n';
import { body } from '@/ui/art/art';
import HouseBody from '@/ui/house/HouseBody.vue';
import { choices, choose, chosen, type Way, welcomeLogo } from './welcome';

const props = defineProps<{ close: () => void }>();
const logo = welcomeLogo();
const list = choices();
const picked = ref<Way>(chosen());
const cards = ref<HTMLButtonElement[]>([]);
const Tick = glyphComponent('IconCheck');

// The sketch of a window at work, drawn as GlimStone draws its pictures: a body from the front with the path on top,
// the sidebar, and one or two panels with a few rows. A mouse pointer clicks the cursor down and opens a folder in one
// window, and drags a file from the left panel to the right in two.
const W = 160;
const H = 100;
const LEFT = 44;
const GAP = 4;
const FRAME = body(0, 0, W, H, 10);
const panels = (way: Way) => {
  const n = way === 'single' ? 1 : 2;
  const w = (W - 8 - LEFT - GAP * (n - 1)) / n;
  return Array.from({ length: n }, (_, i) => ({ x: LEFT + i * (w + GAP), w }));
};
// Each row's place, how much of the panel's width its name takes, and how wide it is in the folder that opens.
const ROWS = [[30, .85, .6], [38, .6, 1.4], [46, .75, .8], [54, .5, 1.6], [62, .7, .9]] as const;
// The mouse pointer, its tip at the origin. It rests on the first row and travels between the stops the keyframes in
// welcome.css name as offsets: the rows, then the path bar in one window or the drop in the right panel in two. For
// reduced motion it stands at each stop in turn, in the order of the last number.
const ARROW = 'M0 0V9l2.4-2.2 1.7 3.6 1.5-.7-1.7-3.5H7Z';
const POINTER = { single: [111, 31.5], dual: [75, 31.5] } as const;
const STOPS = {
  single: [[0, 0, 0], [0, 8, 1], [0, 16, 2], [-83, -19.5, 3]],
  dual: [[0, 0, 0], [0, 8, 1], [58, 40, 2], [0, 16, 3]],
} as const;

function pick(way: Way) {
  picked.value = way;
  choose(way);
}

function onKey(e: KeyboardEvent, i: number) {
  const n = list.length;
  const rtl = getComputedStyle(e.currentTarget as Element).direction === 'rtl';
  const step = { ArrowDown: 1, ArrowUp: -1, ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key];
  let to: number | undefined;
  if (step) to = (i + step + n) % n;
  else if (e.key === 'Home') to = 0;
  else if (e.key === 'End') to = n - 1;
  else if (e.key === 'Enter') {
    e.preventDefault();
    pick(list[i]!.id);
    props.close();
    return;
  } else return;
  e.preventDefault();
  pick(list[to]!.id);
  void nextTick(() => cards.value[to!]?.focus());
}
</script>

<template>
  <HouseBody :head="t('welcome.lead')" layout="form" :close="close">
    <template #stage><span class="wl-logo" v-html="logo"></span></template>
    <div class="wl">
      <div class="wl-ways" role="radiogroup" :aria-label="t('welcome.lead')">
        <button
          v-for="(c, i) in list" :key="c.id" ref="cards" type="button" role="radio" class="wl-way"
          :class="{ 'wl-way--on': c.id === picked }" :aria-checked="c.id === picked" :tabindex="c.id === picked ? 0 : -1"
          :data-way="c.id" :style="{ '--wl-i': i }" @click="pick(c.id)" @keydown="onKey($event, i)"
        >
          <svg class="wl-sketch glim-art glim-art-scene own-art" :viewBox="`0 0 ${W} ${H}`" aria-hidden="true" focusable="false">
            <g data-part="frame" class="glim-art-l1" v-html="FRAME"></g>
            <g data-part="bar" class="glim-art-l2">
              <rect class="wl-sketch-bar" x="8" y="8" :width="W - 16" height="9" rx="4.5" />
              <rect class="wl-sk-crumb" x="11" y="10.5" width="22" height="4" rx="2" />
            </g>
            <g data-part="side" class="glim-art-l2">
              <rect class="wl-sketch-panel" x="8" y="22" width="30" height="70" rx="4" />
              <template v-for="[y] in ROWS.slice(0, 3)" :key="y">
                <rect class="wl-sk-mark" x="12" :y="y - .5" width="4" height="4" rx="1" />
                <rect class="wl-sketch-row" x="18" :y="y" width="15" height="3" rx="1.5" />
              </template>
            </g>
            <g data-part="panels" class="glim-art-l3">
              <rect v-for="(p, k) in panels(c.id)" :key="k" class="wl-sketch-panel" :x="p.x" y="22" :width="p.w" height="70" rx="4" />
            </g>
            <g data-part="rows" class="glim-art-l4">
              <g v-for="(p, k) in panels(c.id)" :key="k">
                <rect v-if="k === 0" class="wl-sk-cursor" :x="p.x + 3" y="28" :width="p.w - 6" height="7" rx="2" />
                <template v-if="k === 0">
                  <rect v-for="(row, r) in ROWS.slice(0, 3)" :key="row[0]" class="wl-sk-glow" :x="p.x + 3" :y="row[0] - 2" :width="p.w - 6" height="7" rx="2" :style="{ '--wl-r': r }" />
                </template>
                <rect v-for="[y] in ROWS" :key="`m${y}`" class="wl-sk-mark" :x="p.x + 6" :y="y - .5" width="4" height="4" rx="1" />
                <rect
                  v-for="([y, share, wide], r) in ROWS" :key="y" class="wl-sketch-row" :class="{ 'wl-sk-row': c.id === 'single' }"
                  :x="p.x + 12" :y="y" :width="(p.w - 18) * share" height="3" rx="1.5" :style="{ '--wl-r': r, '--wl-wide': wide }"
                />
                <template v-if="c.id === 'single'">
                  <rect v-for="[y, share, wide] in ROWS" :key="y" class="wl-sk-alt" :x="p.x + 12" :y="y" :width="(p.w - 18) * share * wide" height="3" rx="1.5" />
                </template>
                <rect v-if="k === 1" class="wl-sk-new" :x="p.x + 12" y="70" :width="(p.w - 18) * .65" height="3" rx="1.5" />
              </g>
            </g>
            <g v-if="c.id === 'dual'" data-part="file" class="glim-art-l5">
              <rect class="wl-sk-chip" :x="LEFT + 4" y="36" width="30" height="7" rx="2" />
            </g>
            <g data-part="pointer" class="glim-art-l6"><g class="glim-art-pop">
              <g :transform="`translate(${POINTER[c.id][0]} ${POINTER[c.id][1]})`">
                <g v-for="[x, y, p] in STOPS[c.id]" :key="p" :transform="`translate(${x} ${y})`">
                  <g class="wl-sk-ptr-at" :style="{ '--wl-p': p }"><path class="wl-sk-arrow" :d="ARROW" /></g>
                </g>
                <g class="wl-sk-ptr">
                  <circle class="wl-sk-tap" r="3" />
                  <path class="wl-sk-arrow" :d="ARROW" />
                </g>
              </g>
            </g></g>
          </svg>
          <span v-if="c.id === picked" class="wl-tick"><Tick /></span>
          <span class="wl-name">{{ c.name }}</span>
          <span class="wl-how">{{ c.how }}</span>
        </button>
      </div>
      <p class="wl-hint">{{ t('welcome.hint') }}</p>
    </div>
  </HouseBody>
</template>
