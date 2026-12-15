<script setup lang="ts">
import { BrandMark, FieldRow, FieldRowGroup, PasswordField, TextField } from '@glimstone/vue';
import { onMounted, ref } from 'vue';
import { cancelBtn, type WinEntry } from '@/core/windows';
import { c, fail, stepFoot } from '@/features/config/shared';
import HouseBody from '@/ui/house/HouseBody.vue';
import { ARROWLOOP_MARK } from '@/features/arrowloop/mark';
import { eyeWords } from '@/ui/kit';

export interface ArrowLoopForm { url: string; token: string }

const props = defineProps<{ win: WinEntry; url: string; tokenSet: boolean; save: (f: ArrowLoopForm) => Promise<boolean>; close?: () => void }>();
const edit = !!props.url;
const url = ref(props.url), token = ref('');
const urlEl = ref<InstanceType<typeof TextField> | null>(null);

async function connect() {
  const u = url.value.trim();
  if (!u) return fail(c('integrations.needUrl'), urlEl.value?.input);
  if (!/^https?:\/\/[^/\s]+/.test(u)) return fail(c('integrations.badUrl'), urlEl.value?.input);
  if (await props.save({ url: u, token: token.value })) props.win.close();
}

onMounted(() => stepFoot(props.win, [
  cancelBtn(),
  { label: edit ? c('save') : c('integrations.connect'), g: edit ? 'IconSave' : 'IconLink', primary: true, run: () => { void connect(); return false; } },
]));
</script>

<template>
  <HouseBody head="ArrowLoop" :sub="c('integrations.alHint')" layout="form" :close="close">
    <template #stage><span class="house-solo house-brand"><BrandMark :svg="ARROWLOOP_MARK.svg" /></span></template>
    <FieldRowGroup>
      <FieldRow :label="c('integrations.address')" :hint="c('integrations.alUrlTip')">
        <TextField id="a-alurl" ref="urlEl" v-model="url" placeholder="http://tower.lan:8095" width="wide" />
      </FieldRow>
      <FieldRow :label="c('integrations.alToken')" :hint="c('integrations.alTokenTip')">
        <PasswordField id="a-altoken" v-model="token" :placeholder="tokenSet ? c('integrations.kept') : ''" width="wide" autocomplete="new-password" :text="eyeWords()" />
      </FieldRow>
    </FieldRowGroup>
  </HouseBody>
</template>
