<script setup lang="ts">
// The name under the target of a new shortcut. It follows the target until it is typed over.
import { FieldRow, TextField } from '@glimstone/vue';
import { computed } from 'vue';
import { t } from '@/i18n';
import { pressPrimary } from '@/ui/kit';

const props = defineProps<{ own: { name: string | null }; auto: (target: string) => string; file: (target: string) => string; taken: (file: string) => boolean; value: string }>();
const name = computed({ get: () => props.own.name ?? props.auto(props.value), set: (v: string) => { props.own.name = v; } });
const why = computed(() => (props.taken(props.file(props.value)) ? t('filesystem.shortcutTaken') : undefined));
</script>

<template>
  <FieldRow :label="t('filesystem.name')" class="house-field">
    <TextField id="sc-name" v-model="name" autocomplete="off" spellcheck="false" width="wide" :error="why" @keydown.enter="pressPrimary" />
  </FieldRow>
</template>
