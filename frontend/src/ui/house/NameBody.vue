<script setup lang="ts">
// The body of a name window. The field starts with the whole name selected, or a file's name up to its extension,
// and Enter takes it.
import { FieldRow, PasswordField, TextField } from '@glimstone/vue';
import { computed, onMounted, ref } from 'vue';
import { stemLength } from '@/files/paths';
import { t } from '@/i18n';
import { eyeWords } from '@/ui/kit';
import HouseBody from './HouseBody.vue';

const props = defineProps<{
  st: { name: string; taken: boolean; why: string };
  head: string;
  sub?: string;
  stem?: boolean;
  field?: string;
  label?: string;
  kind: 'name' | 'number' | 'password';
  art: (taken: boolean) => string;
  tag?: (value: string) => string;
  close?: () => void;
}>();
const input = ref<InstanceType<typeof TextField> | InstanceType<typeof PasswordField> | null>(null);
// Drawn again only when the name turns taken or free, so the picture does not replay its entrance on every key.
const pic = computed(() => props.art(props.st.taken));
const shown = computed(() => (props.tag ? props.tag(props.st.name.trim()) : props.st.name));
onMounted(() => setTimeout(() => input.value?.input?.setSelectionRange(0, stemLength(props.st.name, !props.stem)), 0));
const enter = (e: KeyboardEvent) => (e.target as Element).closest('.win')?.querySelector<HTMLElement>('.glim-modal-foot .glim-btn--accent')?.click();
</script>

<template>
  <HouseBody :head="head" :sub="sub" layout="name" :close="close">
    <template #stage>
      <span class="house-solo" v-html="pic"></span>
      <span class="house-tag" :class="{ 'house-tag--bad': st.taken }">{{ shown || ' ' }}</span>
    </template>
    <FieldRow :label="label || t('columns.name')" class="house-field">
      <PasswordField v-if="kind === 'password'" :id="field || 'nm'" ref="input" v-model="st.name" autocomplete="current-password" :text="eyeWords()" width="wide" :error="st.taken ? st.why : undefined" @keydown.enter="enter" />
      <TextField v-else :id="field || 'nm'" ref="input" v-model="st.name" autocomplete="off" spellcheck="false" :inputmode="kind === 'number' ? 'numeric' : undefined" width="wide" :error="st.taken ? st.why : undefined" @keydown.enter="enter" />
    </FieldRow>
  </HouseBody>
</template>
