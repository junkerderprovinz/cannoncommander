<script setup lang="ts">
// Ordner vergleichen: the two folders side by side, each with what it holds newer or alone.
import { computed } from 'vue';
import type { CompareState, Comparison } from '@/api/tools';
import { plural, t } from '@/i18n';
import HouseBody from '@/ui/house/HouseBody.vue';
import { end } from '@/ui/house/scenes';

const props = defineProps<{ left: string; right: string; counts: Comparison['counts']; close?: () => void }>();
const pic = end('folder');
const n = (s: CompareState) => props.counts[s] ?? 0;
const diffs = computed(() => n('newerL') + n('newerR') + n('differ') + n('onlyL') + n('onlyR'));
const head = computed(() => (diffs.value ? plural(diffs.value, 'compare.diffs') : t('compare.equal')));
const sub = computed(() => [n('same') && plural(n('same'), 'compare.alike'), n('differ') && plural(n('differ'), 'compare.differing')].filter(Boolean).join(' ') || undefined);
const sides = computed(() => [
  { key: 'L', name: props.left, newer: n('newerL'), only: n('onlyL') },
  { key: 'R', name: props.right, newer: n('newerR'), only: n('onlyR') },
]);
</script>

<template>
  <HouseBody layout="choice" :head="head" :sub="sub" :close="close">
    <template #stage>
      <div class="house-versus">
        <div v-for="s in sides" :key="s.key" class="house-side">
          <span class="house-tile" v-html="pic"></span>
          <b>{{ s.name }}</b>
          <span v-if="s.newer" class="win">{{ plural(s.newer, 'compare.newerHere') }}</span>
          <span v-if="s.only">{{ plural(s.only, 'compare.onlyHere') }}</span>
        </div>
      </div>
    </template>
  </HouseBody>
</template>
