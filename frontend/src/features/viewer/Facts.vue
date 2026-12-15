<script setup lang="ts">
// The lines that describe a file: its size, what the renderer found it to be, when it changed and who may use it.
import { FieldRow } from '@glimstone/vue';
import { fmtSize, fmtTime } from '@/core/format';
import { t } from '@/i18n';
import type { FileNode } from './kinds';

defineProps<{ n: FileNode; info: string }>();
</script>

<template>
  <FieldRow :label="t('viewer.details.size')" :value="n.sizeUnknown ? t('files.unmeasured') : fmtSize(n.size) || '0 B'" />
  <FieldRow v-if="info" :label="n.dir ? t('viewer.details.content') : t('viewer.details.format')" :value="info" />
  <FieldRow :label="t('viewer.details.changed')" :value="fmtTime(n.time)" />
  <FieldRow :label="t('viewer.details.owner')" :value="`${n.owner || 'nobody'}:${n.group || 'users'}`" />
  <FieldRow :label="t('viewer.details.rights')" :value="n.mode || '0664'" />
</template>
