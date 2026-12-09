<script setup lang="ts">
// The page an internet shortcut leads to: its video in the site's own player, or its picture, with the title and a
// button to the browser. The server reads the page, so the picture arrives without the app loading anything from the web.
import { Button } from '@glimstone/vue';
import { computed, onMounted, ref } from 'vue';
import { call } from '@/api/client';
import { actions, run } from '@/core/actions';
import { t } from '@/i18n';
import { joinPath } from '../kinds';
import type { REmits, RProps } from './types';

interface WebPage { url: string; title?: string; site?: string; description?: string; image?: string; player?: string }

const props = defineProps<RProps>();
const emit = defineEmits<REmits>();
const target = props.n.shortcut!.target!;
const page = ref<WebPage | null>(null);
const host = computed(() => new URL(target).hostname.replace(/^www\./, ''));

onMounted(async () => {
  try {
    page.value = (await call<WebPage>('/tools/webpage?url=' + encodeURIComponent(target))).body!;
  } catch {
    page.value = { url: target };
  }
  emit('info', page.value.site || host.value);
});

function open() {
  if (actions.launch) run('launch', joinPath(props.folder, props.n.name));
  else window.open(target, '_blank', 'noopener');
}
</script>

<template>
  <div class="cv-web" :class="{ compact }">
    <div v-if="page?.player" class="cv-web-screen">
      <iframe :src="page.player" :title="page.title || host" referrerpolicy="strict-origin-when-cross-origin"
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen></iframe>
    </div>
    <img v-else-if="page?.image" class="cv-web-pic" :src="page.image" alt="" />
    <div class="cv-web-text">
      <div class="glim-eyebrow">{{ page?.site || host }}</div>
      <div class="cv-web-title">{{ page?.title || host }}</div>
      <p v-if="page?.description" class="cv-web-desc">{{ page.description }}</p>
      <p v-else-if="page && !page.title" class="cv-web-desc">{{ t('viewer.web.unreachable') }}</p>
      <div class="cv-web-url">{{ target }}</div>
    </div>
    <div v-if="!compact"><Button :label="t('viewer.web.open')" label-key="IconExternalLink" @click="open" /></div>
  </div>
</template>
