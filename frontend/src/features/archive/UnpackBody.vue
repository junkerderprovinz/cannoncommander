<script setup lang="ts">
// Entpacken: one line for what is unpacked and where it lands, the options below it.
import { pathField } from '@/ui/picker';
import { FieldRow, FieldRowGroup, PasswordField, PathField, Pill, Selector, Toggle } from '@glimstone/vue';
import { computed, watchEffect } from 'vue';
import { fmtSize } from '@/core/format';
import { G } from '@/core/glyphs';
import type { Entry } from '@/files/entries';
import { join } from '@/files/paths';
import { t } from '@/i18n';
import FinalPath from '@/ui/FinalPath.vue';
import { eyeWords, plural, segItems } from '@/ui/kit';
import { clean, folderState } from '@/ui/tools';
import { stripArchive } from './names';

export interface UnpackState {
  inside: boolean; items: Entry[]; archive: string; dest: string; own: boolean; clash: 'skip' | 'both' | 'replace';
  password: string; locked: boolean; ok: boolean; size: number | null;
}
const props = defineProps<{ st: UnpackState }>();
const clashes = computed(() => [['skip', t('archive.skip'), 'IconForward'], ['both', t('archive.both'), 'IconCopy'], ['replace', t('archive.replace'), 'IconSync']] as const);
const ok = folderState(() => props.st.dest);
watchEffect(() => { props.st.ok = !!ok.value; });
const what = computed(() => {
  const { inside, items, archive } = props.st;
  const one = items.length === 1 ? items[0]!.name : '';
  if (inside) return t('archive.fromArchive', { objects: one || plural(items.length, 'ui.objects'), name: archive });
  return one || plural(items.length, 'archive.archives');
});
const total = computed(() => fmtSize(props.st.items.reduce((a, k) => a + (k.size || 0), 0)) || '0 B');
</script>

<template>
  <div class="xsheet">
    <span class="xsheet-tile"><G n="IconArchive" /></span>
    <span class="xsheet-say">
      <b :title="st.items.map((k) => k.name).join('\n')">{{ what }}</b>
      <span id="x-final" class="bk-lands">
        <span class="glim-num">{{ total }}</span><span class="bk-arrow sm"><G n="IconForward" /></span>
        <Pill v-if="ok === false" tone="fail">{{ t('ui.noFolder') }}</Pill>
        <template v-else-if="st.own"><FinalPath :path="join(clean(st.dest), stripArchive(st.inside ? st.archive : st.items[0]!.name))" /><Pill v-if="!st.inside && st.items.length > 1">{{ plural(st.items.length - 1, 'archive.more') }}</Pill></template>
        <FinalPath v-else :path="clean(st.dest)" />
      </span>
    </span>
  </div>
  <FieldRowGroup :columns="2" class="bk-xopts">
    <FieldRow wide :label="t('archive.folder')"><PathField v-model="st.dest" v-bind="pathField('x-dest')" /></FieldRow>
    <FieldRow :label="t('archive.own')" :hint="t('archive.ownTip')"><Toggle id="x-own" v-model="st.own" /></FieldRow>
    <FieldRow :label="t('archive.clash')" :hint="t('archive.clashTip')"><Selector id="x-clash" v-model="st.clash" :items="segItems(clashes)" size="sm" activation="manual" inline button-height /></FieldRow>
    <FieldRow v-if="st.locked" wide :label="t('archive.unpackPassword')" :hint="t('archive.unpackPasswordTip')"><PasswordField id="x-pw" v-model="st.password" width="grow" autocomplete="new-password" :text="eyeWords()" /></FieldRow>
  </FieldRowGroup>
</template>
