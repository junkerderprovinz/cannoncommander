<script setup lang="ts">
// Adobe and design files as the server draws them: their pages where MuPDF reads them, otherwise the preview picture
// the file carries or the one the computer draws. A file without any gets a short note.
import { EmptyState } from '@glimstone/vue';
import { ref } from 'vue';
import { t } from '@/i18n';
import Pages from './Pages.vue';
import type { KeyHandler, REmits, RProps } from './types';
import { emptyArt } from '@/ui/art/empty';

// Stage listens for failed, which the inner renderers emit on the way to this one's own fallbacks.
defineOptions({ inheritAttrs: false });
const props = defineProps<RProps>();
const emit = defineEmits<REmits>();
const none = ref(false);
const inner = ref<{ keys?: KeyHandler } | null>(null);
defineExpose({ keys: (e: KeyboardEvent, c: string) => inner.value?.keys?.(e, c) });
</script>

<template>
  <EmptyState v-if="none" nested :glyph="emptyArt('unseen')" :title="t('viewer.design.none')" />
  <Pages v-else ref="inner" v-bind="props" @info="emit('info', $event)" @failed="none = true" />
</template>
