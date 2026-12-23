<script setup lang="ts">
// The copy, move and hard link window: the way from here to the target, and the target to change. Names that exist
// in the target are asked about when the job meets them.
import { FieldRow, PathField, Pill } from '@glimstone/vue';
import { computed } from 'vue';
import type { Preflight, Rule } from '@/api/ops';
import type { PathUser } from '@/api/usedby';
import { fmtSize } from '@/core/format';
import type { Entry } from '@/files/entries';
import { plural, t } from '@/i18n';
import { diskName } from '@/features/jobs/label';
import HouseBody from '@/ui/house/HouseBody.vue';
import { end, pile } from '@/ui/house/scenes';
import { pathField } from '@/ui/picker';
import { ensureDir, placeName, sizeOf } from './paths';
import SpacePanel from './SpacePanel.vue';

export interface TransferState {
  kind: 'copy' | 'move' | 'link';
  items: Entry[];
  from: string;
  dest: string;
  rule: Rule;
  verify: boolean;
  pf: Preflight | null;
  users?: PathUser[];
}
const props = defineProps<{ st: TransferState; close?: () => void }>();

const what = computed(() => (props.st.items.length === 1 ? props.st.items[0]!.name : plural(props.st.items.length, 'transfer.objects')));
const size = computed(() => fmtSize(props.st.items.reduce((a, k) => a + sizeOf(k), 0)) || '0 B');
const clean = (p: string) => p.trim().replace(/(.)\/$/, '$1') || '/';
const same = computed(() => props.st.pf?.same ?? []);
const space = computed(() => props.st.pf?.unraid?.space);
const ends = { from: pile(props.st.items), folder: end('folder'), disk: end('disk') };
const route = computed(() => {
  const s = space.value, to = placeName(clean(props.st.dest));
  return { from: ends.from, to: s ? ends.disk : ends.folder, fromLabel: placeName(props.st.from), toLabel: s ? diskName(s.disk || s.pool) || to : to };
});
const head = computed(() => (space.value ? t('transfer.space.title') : t(`transfer.ask.${props.st.kind}`, { what: what.value })));
const sub = computed(() => (props.st.kind === 'link' ? t('transfer.linkTip') : t('transfer.fromWhere', { size: size.value, from: placeName(props.st.from) })));
</script>

<template>
  <HouseBody :head="head" :sub="sub" :route="route" :full="!!space" :users="st.users" :close="close">
    <FieldRow :label="t('transfer.to')" class="house-field"><PathField v-model="st.dest" v-bind="pathField('dest')" /></FieldRow>
    <SpacePanel v-if="space" :space="space" :dest="clean(st.dest)" @dest="(p) => ensureDir(p).then(() => { st.dest = p; })" />
    <FieldRow v-if="same.length" :label="t('transfer.sameSkip')" :hint="t('transfer.sameSkipTip')">
      <span id="xsame" class="xsame"><Pill v-for="n in same.slice(0, 3)" :key="n" tone="state">{{ n }}</Pill><Pill v-if="same.length > 3">{{ plural(same.length - 3, 'transfer.more') }}</Pill></span>
    </FieldRow>
  </HouseBody>
</template>
