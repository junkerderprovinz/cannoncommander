<script setup lang="ts">
// The places a link can go through, as tiles with their own marks. The picked one carries the accent ring.
import { BrandMark } from '@glimstone/vue';
import { glyphComponent } from '@/core/glyphs';
import type { Shown } from './targets';

defineProps<{ items: (Shown & { id: string })[]; picked: string; label: string }>();
const emit = defineEmits<{ pick: [id: string] }>();
</script>

<template>
  <div class="house-tiles" role="radiogroup" :aria-label="label">
    <button v-for="x in items" :key="x.id" type="button" class="house-tg" role="radio" :aria-checked="picked === x.id"
      :class="{ 'house-tg--on': picked === x.id }" :data-target="x.id" @click="emit('pick', x.id)">
      <span class="house-tg-mark">
        <BrandMark v-if="x.brand.svg" :svg="x.brand.svg" />
        <img v-else-if="x.brand.img" :src="x.brand.img" alt="" />
        <component :is="glyphComponent(x.brand.glyph)" v-else />
      </span>
      <span class="house-tg-name">{{ x.title }}</span>
      <span v-if="x.sub" class="house-tg-sub">{{ x.sub }}</span>
    </button>
  </div>
</template>
