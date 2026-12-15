<script setup lang="ts">
// The brand picked in a picker window, named above its form, which stands on the window itself.
import type { TileMark } from '@glimstone/core';
import { BrandMark } from '@glimstone/vue';
import { computed, type Component } from 'vue';

const props = defineProps<{ name: string; mark: TileMark | Component }>();
const brand = computed(() => ('svg' in props.mark ? (props.mark as TileMark) : null));
</script>

<template>
  <p class="picked-head" data-picked>
    <span class="picked-tile" :style="brand ? { background: brand.tile, color: brand.ink } : undefined">
      <BrandMark v-if="brand" :svg="brand.svg" /><component :is="mark" v-else />
    </span>
    <span class="picked-name">{{ name }}</span>
  </p>
</template>

<style scoped>
.picked-head { display: flex; align-items: center; gap: .75rem; margin: 0 0 1rem; }
.picked-tile { display: grid; place-items: center; flex: none; width: 2.5rem; height: 2.5rem; padding: .4rem; border-radius: var(--radius-control); background: var(--accent); color: var(--accent-contrast); }
.picked-tile :deep(svg) { display: block; width: 100%; height: 100%; }
.picked-name { font-size: 15px; font-weight: 600; }
</style>
