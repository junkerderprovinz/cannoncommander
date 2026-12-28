<script setup lang="ts">
import { SubCard } from '@glimstone/vue';
import { Collapsible } from '@glimstone/vue/Collapsible';
import { computed, onMounted, ref } from 'vue';
import { admin, type ReleaseNote } from '@/api/admin';
import { closeBtn, type WinEntry } from '@/core/windows';
import { c, stepFoot } from '@/features/config/shared';
import { REPO } from '@/features/config/support';
import { markSeen } from '../help';
import { ReleaseNotes } from './ReleaseNotes';

const props = defineProps<{ win: WinEntry; version: string }>();
const notes = ref<ReleaseNote[]>([]), failed = ref(false);
const current = computed(() => notes.value[0]), older = computed(() => notes.value.slice(1));
const plain = (v: string) => v.replace(/^v/, '');

onMounted(async () => {
  stepFoot(props.win, [
    { label: c('news.releases'), g: 'IconGithub', run: () => { window.open(`${REPO}/releases`, '_blank', 'noopener'); return false; } },
    closeBtn(),
  ]);
  try {
    notes.value = await admin.releaseNotes();
    markSeen(props.version);
  } catch {
    failed.value = true;
  }
});
</script>

<template>
  <p v-if="failed" class="a-text">{{ c('news.failed') }}</p>
  <SubCard v-if="current" :title="plain(current.version)" :data-release="current.version"><ReleaseNotes :body="current.body" /></SubCard>
  <SubCard v-if="older.length" :title="c('news.older')">
    <Collapsible v-for="n in older" :key="n.version" :label="plain(n.version)" :data-release="n.version"><ReleaseNotes :body="n.body" /></Collapsible>
  </SubCard>
</template>
