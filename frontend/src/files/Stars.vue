<script setup lang="ts">
// Five stars that fill by halves. Editable, each star is a button: its left half gives half a star where halves are
// allowed, its right half and the keyboard the whole star. While the pointer is over them they show what a click
// would give.
import { computed, ref } from 'vue';
import { plural, t } from '@/i18n';

const props = defineProps<{ stars: number; editable?: boolean; halves?: boolean }>();
const emit = defineEmits<{ rate: [stars: number] }>();
const aimed = ref<number>();
const shown = computed(() => aimed.value ?? props.stars);
const fill = (n: number) => (shown.value >= n ? 'on' : shown.value === n - 0.5 ? 'half' : '');

// In a language written right to left a star begins with its right half.
function at(n: number, e: MouseEvent) {
  if (!props.halves) return n;
  const el = e.currentTarget as HTMLElement;
  const box = el.getBoundingClientRect();
  const rtl = getComputedStyle(el).direction === 'rtl';
  return (rtl ? e.clientX > box.left + box.width / 2 : e.clientX < box.left + box.width / 2) ? n - 0.5 : n;
}
// A click on the rating the file already has takes it away, as in the music players. A click from the keyboard comes
// without a detail and gives the whole star.
function click(n: number, e: MouseEvent) {
  const stars = e.detail ? at(n, e) : n;
  emit('rate', stars === props.stars ? 0 : stars);
}
</script>

<template>
  <span v-if="editable" class="stars" role="group" :aria-label="plural(stars, 'rating.stars')" @pointerleave="aimed = undefined">
    <button v-for="n in 5" :key="n" type="button" :class="fill(n)" :aria-label="n === stars ? t('rating.clear') : plural(n, 'rating.stars')" @pointermove="aimed = at(n, $event)" @click.stop="click(n, $event)">{{ fill(n) === 'on' ? '★' : '☆' }}</button>
  </span>
  <span v-else class="stars" role="img" :aria-label="plural(stars, 'rating.stars')"><span v-for="n in 5" :key="n" :class="fill(n)">{{ fill(n) === 'on' ? '★' : '☆' }}</span></span>
</template>
