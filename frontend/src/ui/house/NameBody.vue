<script setup lang="ts">
// The body of a name window. The field starts with the whole name selected, or a file's name up to its extension,
// and Enter takes it.
import { FieldRow, TextField } from '@glimstone/vue';
import { computed, onMounted, ref } from 'vue';
import { stemLength } from '@/files/paths';
import { t } from '@/i18n';
import HouseBody from './HouseBody.vue';

const props = defineProps<{
  st: { name: string; taken: boolean };
  head: string;
  sub?: string;
  stem?: boolean;
  field?: string;
  art: (taken: boolean) => string;
  takenText: string;
  close?: () => void;
}>();
const input = ref<InstanceType<typeof TextField> | null>(null);
// Drawn again only when the name turns taken or free, so the picture does not replay its entrance on every key.
const pic = computed(() => props.art(props.st.taken));
onMounted(() => setTimeout(() => input.value?.input?.setSelectionRange(0, stemLength(props.st.name, !props.stem)), 0));
const enter = (e: KeyboardEvent) => (e.target as Element).closest('.win')?.querySelector<HTMLElement>('.glim-modal-foot .glim-btn--accent')?.click();
</script>

<template>
  <HouseBody :head="head" :sub="sub" layout="name" :close="close">
    <template #stage>
      <span class="house-solo" v-html="pic"></span>
      <span class="house-tag" :class="{ 'house-tag--bad': st.taken }">{{ st.name || ' ' }}</span>
    </template>
    <FieldRow :label="t('columns.name')" class="house-field">
      <TextField :id="field || 'nm'" ref="input" v-model="st.name" autocomplete="off" spellcheck="false" width="wide" :error="st.taken ? takenText : undefined" @keydown.enter="enter" />
    </FieldRow>
  </HouseBody>
</template>
