<script lang="ts">
import { ref } from 'vue';

// What someone typed to try the fonts with stays while they step from one font to the next.
const own = ref('');
</script>

<script setup lang="ts">
// A font in its own letters, as a font viewer shows it: its name, the alphabet, the digits and a sentence, or one typed
// in, in growing sizes. The face lives only as long as the preview, so stepping through a folder of fonts leaves none
// behind.
import { IconButton, TextField } from '@glimstone/vue';
import { onBeforeUnmount, onMounted } from 'vue';
import { glyphComponent } from '@/core/glyphs';
import { t } from '@/i18n';
import { rawUrl } from '../content';
import { fontName } from '../font';
import { ext, joinPath, stem } from '../kinds';
import type { REmits, RProps } from './types';

const props = defineProps<RProps>();
const emit = defineEmits<REmits & { (e: 'failed'): void }>();

const family = `cc-font-${Math.random().toString(36).slice(2)}`;
const KIND: Record<string, string> = { ttf: 'truetype', otf: 'opentype', woff: 'web', woff2: 'web' };
const LETTERS = ['ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz', '0123456789 .:,;(*!?\'")'];
const SIZES = props.compact ? [14, 20, 28, 40, 56, 72] : [12, 18, 24, 36, 48, 60, 72];
const title = ref('');
let face: FontFace | null = null;

onMounted(async () => {
  try {
    const res = await fetch(rawUrl(joinPath(props.folder, props.n.name), false, props.n.time));
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.arrayBuffer();
    const name = await fontName(data);
    face = await new FontFace(family, data).load();
    document.fonts.add(face);
    title.value = name ? `${name.family} ${name.style}`.trim() : stem(props.n.name);
    emit('info', [t(`viewer.font.${KIND[ext(props.n.name)]}`), name?.version].filter(Boolean).join(', '));
  } catch {
    emit('failed');
  }
});
onBeforeUnmount(() => { if (face) document.fonts.delete(face); });
</script>

<template>
  <div v-if="title" class="cv-scroll">
    <div class="cv-font" :class="{ compact }">
      <h2 :style="{ fontFamily: family }">{{ title }}</h2>
      <p v-for="l in LETTERS" :key="l" class="abc" :style="{ fontFamily: family }">{{ l }}</p>
      <div class="cv-font-try">
        <TextField v-model="own" class="cv-font-own" :label="t('viewer.font.own')" :placeholder="t('viewer.font.own')" spellcheck="false" autocomplete="off" />
        <IconButton v-if="own" class="cv-font-reset" :tip="t('viewer.font.reset')" :glyph="glyphComponent('IconResetArrow')" @click="own = ''" />
      </div>
      <p v-for="s in SIZES" :key="s" class="at" :style="{ fontFamily: family, fontSize: `${s}px` }"><span class="pt">{{ s }}</span>{{ own || t('viewer.font.sample') }}</p>
    </div>
  </div>
</template>
