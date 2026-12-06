<script setup lang="ts">
// The name of a drive as a field where the drive is shown, with all of it selected.
import { onMounted, ref } from 'vue';
import { t } from '@/i18n';
import { endDriveName, saveDriveName, shownDriveName } from './driveNames';

const props = defineProps<{ path: string }>();
const input = ref<HTMLInputElement | null>(null);
let done = false;

onMounted(() => {
  input.value!.value = shownDriveName(props.path);
  input.value!.focus();
  input.value!.select();
});

// In a panel the keys go back to the list, found before the saved name takes the field away.
function finish(keep: boolean) {
  if (done) return;
  done = true;
  const list = input.value?.closest<HTMLElement>('.list');
  if (keep) saveDriveName(input.value!.value);
  else endDriveName();
  list?.focus();
}

function key(e: KeyboardEvent) {
  if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); finish(true); }
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
}
</script>

<template>
  <input ref="input" class="rn-field" :aria-label="t('files.renameField')" spellcheck="false" autocomplete="off"
    @keydown="key" @blur="finish(true)" @click.stop @dblclick.stop @pointerdown.stop @contextmenu.stop @dragstart.prevent>
</template>
