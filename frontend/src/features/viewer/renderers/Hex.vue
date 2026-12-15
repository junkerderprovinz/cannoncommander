<script setup lang="ts">
// Everything without a better view gets the start of its bytes, as a lister would show it. The preview shows such a
// file by its icon and its properties, which say more at a glance.
import { EmptyState, InfoBubble, Pill } from '@glimstone/vue';
import { computed, onMounted, ref } from 'vue';
import { kindOf } from '@/core/glyphs';
import EntryGlyph from '@/files/EntryGlyph.vue';
import type { Entry } from '@/files/entries';
import { plural, t } from '@/i18n';
import { fsHex } from '../content';
import Facts from '../Facts.vue';
import { joinPath } from '../kinds';
import { hexRows, kindOfBytes } from '../hex';
import type { REmits, RProps } from './types';
import { emptyArt } from '@/ui/art/empty';

const props = defineProps<RProps>();
const emit = defineEmits<REmits>();
const bytes = ref<Uint8Array | null>(null);
const failed = ref(false);
const rows = computed(() => (bytes.value ? hexRows(bytes.value) : []));
const info = ref('');
const entry = computed(() => ({ ...props.n, kind: kindOf(props.n) }) as Entry);

onMounted(async () => {
  try {
    bytes.value = (await fsHex(joinPath(props.folder, props.n.name), 0, props.compact ? 192 : 512)).bytes;
    info.value = t(`viewer.hex.${kindOfBytes(bytes.value)}`);
    emit('info', info.value);
  } catch {
    failed.value = true;
  }
});
</script>

<template>
  <div v-if="compact" class="cv-glance">
    <span class="cv-glance-icon"><EntryGlyph :k="entry" :folder="folder" :px="96" /></span>
    <div class="glim-eyebrow">{{ n.name }}</div>
    <Facts :n="n" :info="info" />
  </div>
  <template v-else>
    <div class="cv-bar">
      <Pill>{{ plural(bytes?.length ?? 0, 'viewer.hex.first') }}</Pill>
      <InfoBubble :tip="t('viewer.hex.tip')" />
    </div>
    <EmptyState v-if="failed" nested :glyph="emptyArt('broken')" :title="t('viewer.failed')" />
    <div v-else class="cv-scroll cv-hex mono">
      <div v-for="r in rows" :key="r.o" class="hx"><span class="o">{{ r.o }}</span><span class="h">{{ r.h }}</span><span class="a">{{ r.a }}</span></div>
    </div>
  </template>
</template>
