<script setup lang="ts">
// A text document as formatted text on a sheet of paper: Word through mammoth, Word 97, OpenDocument and RTF through
// readers of their own. Without an office server there are no real pages, so the paper simply grows with the text.
import DOMPurify from 'dompurify';
import { onMounted, ref } from 'vue';
import { t } from '@/i18n';
import { rawUrl } from '../content';
import { ext, joinPath } from '../kinds';
import { readDoc } from '../legacy';
import { readOdt } from '../odf';
import { readRtf } from '../rtf';
import type { REmits, RProps } from './types';
import { twice } from '@/core/lazy';

const props = defineProps<RProps>();
const emit = defineEmits<REmits & { (e: 'failed'): void }>();
const html = ref<string | null>(null);

async function convert(e: string, data: ArrayBuffer) {
  if (e === 'odt') return readOdt(new Uint8Array(data));
  if (e === 'doc' || e === 'dot') return readDoc(new Uint8Array(data));
  if (e === 'rtf') return readRtf(new TextDecoder('latin1').decode(data));
  const { convertToHtml } = await twice(() => import('mammoth'))();
  const out = await convertToHtml({ arrayBuffer: data }, { styleMap: ["p[style-name='Title'] => h1:fresh", "p[style-name='Subtitle'] => p.lead:fresh"] });
  return out.value;
}

onMounted(async () => {
  try {
    const res = await fetch(rawUrl(joinPath(props.folder, props.n.name)));
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.arrayBuffer();
    html.value = DOMPurify.sanitize(await convert(ext(props.n.name), data));
    emit('info', t('viewer.office.doc'));
  } catch {
    emit('failed');
  }
});
</script>

<template>
  <div v-if="compact" class="cv-paper"><div class="pg" v-html="html ?? ''"></div></div>
  <div v-else class="cv-pages"><div class="cv-paper flow"><div class="pg" v-html="html ?? ''"></div></div></div>
</template>
