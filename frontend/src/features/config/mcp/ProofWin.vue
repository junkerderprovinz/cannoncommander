<script setup lang="ts">
// A step that hands out more than reading: allowing a key to write, or replacing it. The server wants a fresh sign-in
// for it, so the password question may come first, and a replaced key shows once, until it is confirmed as copied.
import { CopyField } from '@glimstone/vue';
import { onMounted, ref } from 'vue';
import { ApiError } from '@/api/client';
import { cancelBtn, type WinEntry } from '@/core/windows';
import { c, fail, stepFoot } from '@/features/config/shared';
import { ReauthCancelled, withPassword } from '@/signin/kit';
import HouseBody from '@/ui/house/HouseBody.vue';
import { copyWords } from '@/ui/kit';

const props = defineProps<{
  win: WinEntry; close: () => void; head: string; sub: string; art: string; verb: string; glyph: string; sure?: string;
  // Resolves to a key to show once, or to nothing.
  run: () => Promise<string | void>;
  done: () => void;
}>();
const secret = ref('');

async function go() {
  let key: string | void;
  try {
    key = await withPassword(props.run);
  } catch (e) {
    if (e instanceof ReauthCancelled) return;
    return fail(e instanceof ApiError ? e.message : c('notSaved'));
  }
  if (!key) {
    props.done();
    props.win.close();
    return;
  }
  secret.value = key;
  props.win.locked = true;
  stepFoot(props.win, [{ label: c('done'), g: 'IconCheck', primary: true, run: () => { props.win.locked = false; props.done(); } }]);
}

onMounted(() => stepFoot(props.win, [cancelBtn(), { label: props.verb, g: props.glyph, primary: true, sure: props.sure, run: () => { go(); return false; } }]));
</script>

<template>
  <HouseBody v-if="secret" :head="c('mcp.newKey')" :sub="c('mcp.copyNow')" :art="art">
    <CopyField width="grow" :value="secret" :label="c('mcp.newKey')" :text="copyWords()" />
  </HouseBody>
  <HouseBody v-else :head="head" :sub="sub" :art="art" :close="close" />
</template>
