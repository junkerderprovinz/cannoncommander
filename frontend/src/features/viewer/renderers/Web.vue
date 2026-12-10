<script setup lang="ts">
// The page an internet shortcut leads to: its video in the site's own player, or its picture, with the title and the
// address that opens it in the browser. The server reads the page, so the picture arrives without the app loading anything from the web.
// A link file without a web address in it, such as a launcher, shows as its text.
import { computed, onMounted, ref } from 'vue';
import { call } from '@/api/client';
import { actions, run } from '@/core/actions';
import { G } from '@/core/glyphs';
import { addressIn } from '@/files/weblink';
import { t } from '@/i18n';
import { fsText } from '../content';
import { joinPath } from '../kinds';
import Text from './Text.vue';
import type { REmits, RProps } from './types';

interface WebPage { url: string; title?: string; site?: string; description?: string; image?: string; player?: string }

const props = defineProps<RProps>();
const emit = defineEmits<REmits>();
const target = ref(props.n.shortcut?.target || '');
const plain = ref(false);
const page = ref<WebPage | null>(null);
const host = computed(() => (target.value ? new URL(target.value).hostname.replace(/^www\./, '') : ''));

onMounted(async () => {
  if (!target.value) {
    target.value = await fsText(joinPath(props.folder, props.n.name), 64 * 1024).then((f) => addressIn(f.text), () => '');
    if (!target.value) {
      plain.value = true;
      return;
    }
  }
  try {
    page.value = (await call<WebPage>('/tools/webpage?url=' + encodeURIComponent(target.value))).body!;
  } catch {
    page.value = { url: target.value };
  }
  emit('info', page.value.site || host.value);
});

function open() {
  if (actions.launch) run('launch', joinPath(props.folder, props.n.name));
  else window.open(target.value, '_blank', 'noopener');
}
</script>

<template>
  <Text v-if="plain" v-bind="props" @info="emit('info', $event)" />
  <div v-else class="cv-web" :class="{ compact }">
    <div v-if="page?.player" class="cv-web-screen">
      <iframe :src="page.player" :title="page.title || host" referrerpolicy="strict-origin-when-cross-origin"
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen></iframe>
    </div>
    <img v-else-if="page?.image" class="cv-web-pic" :src="page.image" alt="" />
    <div class="cv-web-text">
      <div class="cv-web-title">{{ page?.title || host }}</div>
      <p v-if="page && !page.player && page.description" class="cv-web-desc">{{ page.description }}</p>
      <p v-else-if="page && !page.title" class="cv-web-desc">{{ t('viewer.web.unreachable') }}</p>
      <a class="cv-web-url" :href="target" :title="t('viewer.web.open')" @click.prevent="open"><G n="IconExternalLink" /><span>{{ target }}</span></a>
    </div>
  </div>
</template>
