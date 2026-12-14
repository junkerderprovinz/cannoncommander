<script setup lang="ts">
// The office suite is picked from tiles, as a remote's provider is, with a tile for going without one.
import type { PickerText } from '@glimstone/core';
import { PickerWindow, type PickerItem } from '@glimstone/vue';
import { computed } from 'vue';
import type { OfficeKind } from '@/api/admin';
import { glyphComponent } from '@/core/glyphs';
import { t } from '@/i18n';
import { OFFICE_MARKS, OFFICE_NAMES } from '@/features/config/officeMarks';
import { c } from '@/features/config/shared';

defineProps<{ selected: OfficeKind }>();
const emit = defineEmits<{ pick: [kind: OfficeKind]; close: [] }>();

const items = computed<PickerItem[]>(() => [
  ...Object.entries(OFFICE_NAMES).map(([id, label]) => ({ id, label, mark: OFFICE_MARKS[id as keyof typeof OFFICE_NAMES] })),
  { id: 'none', label: c('integrations.none'), mark: glyphComponent('IconClose'), last: true },
]);
const text = computed<PickerText>(() => ({
  search: c('integrations.officeSearch'),
  none: c('integrations.officeSearchNone'),
  clear: c('remotes.clear'),
  close: t('core.close'),
  cancel: t('core.cancel'),
  back: c('back'),
}));

function pick(id: string) {
  emit('pick', id as OfficeKind);
  emit('close');
}
</script>

<template>
  <PickerWindow :title="c('integrations.pickOffice')" :items="items" :text="text" :selected="selected" @pick="pick" @close="emit('close')" />
</template>
