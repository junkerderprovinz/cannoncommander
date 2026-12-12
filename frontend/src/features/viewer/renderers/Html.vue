<script setup lang="ts">
// An HTML file as the page it draws. The frame runs no script, and the server sends the file under a policy that
// loads nothing from elsewhere, so opening a saved page tells no one.
import { onMounted } from 'vue';
import { rawUrl } from '../content';
import { joinPath, langOf } from '../kinds';
import type { REmits, RProps } from './types';

const props = defineProps<RProps>();
const emit = defineEmits<REmits>();
onMounted(() => emit('info', langOf(props.n)));
</script>

<template>
  <div class="cv-paper cv-html" :class="{ flow: !compact }">
    <iframe :src="rawUrl(joinPath(folder, n.name), false, n.time)" sandbox="" :title="n.name"></iframe>
  </div>
</template>
