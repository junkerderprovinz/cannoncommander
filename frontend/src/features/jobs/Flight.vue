<script setup lang="ts">
// Where a job goes: its two ends as house pictures, a folder and the folder or trash it goes to, with sheets flying
// from one to the other. The goal gives a little each time a sheet lands, and a finished job shows it with a seal.
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { dial, moving } from '@/core/motion';
import { disc, kit, part, picture, pop } from '@/ui/art/art';

const props = defineProps<{ from: string; to: string; trash?: boolean; moving?: boolean; paused?: boolean; done?: boolean }>();

const FROM = picture([0, 0, 120, 96], part('folder', 1, kit('folder', 60, 48, 112)));
const SEAL = picture([0, 0, 120, 96], part('seal', 1, pop(disc(94, 70, 30, 'ok')))
  + part('tick', 2, '<g class="glim-art-draw"><path d="M81 70.5L90.5 80L107 62" pathLength="1" fill="none" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" class="glim-art-stroke-cut"/></g>'));
const goal = computed(() => picture([0, 0, 120, 96], props.trash ? part('bin', 1, kit('bin', 60, 48, 80)) : part('folder', 1, kit('folder', 60, 48, 112))));
const sheet = () => picture([0, 0, 80, 100], part('sheet', 1, kit('sheet', 40, 50, 74)));
const resting = sheet();

const flights = ref<{ id: number; svg: string }[]>([]);
let next = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

// The motion level sets the pace, so a calmer level sends fewer files, and none fly where motion is off.
function gap() {
  return moving() ? dial('--motion-fly-gap') : 0;
}
function launch() {
  const s = gap();
  if (!s) flights.value = [];
  else if (props.moving && flights.value.length < 3) flights.value.push({ id: next++, svg: sheet() });
  timer = setTimeout(launch, (s || 1) * 1000);
}
// Every landing gives the goal a beat, from the start again when the last one is still going.
const goalTile = ref<HTMLElement | null>(null);
function land(id: number) {
  flights.value = flights.value.filter((f) => f.id !== id);
  const el = goalTile.value;
  if (!el || props.done) return;
  el.classList.remove('jfly-caught');
  void el.offsetWidth;
  el.classList.add('jfly-caught');
}
watch(() => props.moving && !props.done, (on) => {
  clearTimeout(timer);
  if (on) launch();
  else flights.value = [];
}, { immediate: true });
onBeforeUnmount(() => clearTimeout(timer));
defineExpose({ land });
</script>

<template>
  <div class="jfly" :class="{ paused, done, flying: flights.length > 0 }">
    <div class="jfly-end"><span class="jfly-tile"><span class="jfly-pic" v-html="FROM"></span></span><span class="jfly-name">{{ from }}</span></div>
    <div class="jfly-sky" aria-hidden="true">
      <span class="jfly-track"></span>
      <template v-if="!done">
        <span class="jfly-rest" v-html="resting"></span>
        <span v-for="f in flights" :key="f.id" class="jfly-lane" @animationend.self="land(f.id)"><span class="jfly-file" v-html="f.svg"></span></span>
      </template>
    </div>
    <div class="jfly-end jfly-end--to">
      <span class="jfly-name">{{ to }}</span>
      <span ref="goalTile" class="jfly-tile" @animationend.self="goalTile?.classList.remove('jfly-caught')">
        <span class="jfly-pic" v-html="goal"></span>
        <span v-if="done" class="jfly-seal" v-html="SEAL"></span>
      </span>
    </div>
  </div>
</template>
