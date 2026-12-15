<script setup lang="ts">
// The preview bar and the quick look: the same renderers, compact, followed by the file's details.
import { SubCard } from '@glimstone/vue';
import { computed, ref } from 'vue';
import Facts from './Facts.vue';
import { type FileNode, viewKind } from './kinds';
import Stage from './Stage.vue';

const props = defineProps<{ n: FileNode; folder: string; autoplay?: boolean }>();
const kind = computed(() => viewKind(props.n));
const info = ref('');
const sibs = computed(() => [props.n]);
</script>

<template>
  <div class="cv-compact" :class="`cvk-${kind}`">
    <Stage :n="n" :folder="folder" :sibs="sibs" compact :autoplay="autoplay" @info="info = $event" />
  </div>
  <SubCard class="cv-details">
    <div class="glim-eyebrow">{{ n.name }}</div>
    <Facts :n="n" :info="info" />
  </SubCard>
</template>
