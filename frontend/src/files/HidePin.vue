<script setup lang="ts">
import { G } from '@/core/glyphs';
import { t } from '@/i18n';
import { hideRow } from './fixedRows';

defineProps<{ id: string; name: string }>();
</script>

<template>
  <button class="unpin" :data-hide="id" :data-tip="t('side.hide')" :aria-label="t('side.hideLabel', { name })" @click.stop="hideRow(id, name)"><G n="IconPin" /></button>
</template>
