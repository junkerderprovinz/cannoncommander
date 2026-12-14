<script setup lang="ts">
// The office suite is picked from tiles, as a remote's provider is.
import type { PickerText } from '@glimstone/core';
import { PickerWindow, type PickerItem } from '@glimstone/vue';
import { computed } from 'vue';
import type { OfficeKind } from '@/api/admin';
import { t } from '@/i18n';
import { OFFICE_MARKS, OFFICE_NAMES } from '@/features/config/officeMarks';
import { c } from '@/features/config/shared';
import { keepLetters, PLAIN_PICKER } from '@/ui/kit';

defineProps<{ selected: OfficeKind }>();
const emit = defineEmits<{ pick: [kind: OfficeKind]; close: [] }>();

const items = computed<PickerItem[]>(() => Object.entries(OFFICE_NAMES).map(([id, label]) => ({ id, label, mark: OFFICE_MARKS[id as keyof typeof OFFICE_NAMES] })));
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
  <PickerWindow :class="PLAIN_PICKER" :title="c('integrations.pickOffice')" :items="items" :text="text" :selected="selected" @keydown.capture="keepLetters" @pick="pick" @close="emit('close')" />
</template>
