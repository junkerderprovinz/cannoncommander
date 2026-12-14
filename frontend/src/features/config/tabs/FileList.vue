<script setup lang="ts">
import { Card, FieldRow, Pill, Toggle } from '@glimstone/vue';
import { computed, onMounted, ref } from 'vue';
import { admin, type AppSettings, type System } from '@/api/admin';
import { prefs, setPref } from '@/core/prefs';
import { toast } from '@/core/toast';
import { c, P, toolLine } from '@/features/config/shared';
import { useUser } from '@/stores/user';

// The preview panel lives in the second window, so turning it on turns both windows on.
const quickview = computed({ get: () => prefs.quickview, set: (on: boolean) => { if (on) prefs.dual = true; setPref('quickview', on); } });

// Thumbnails and video playback are the server's, so only an admin sees them.
const app = ref<AppSettings | null>(null), sys = ref<System | null>(null);
onMounted(() => {
  if (!useUser().admin()) return;
  admin.app().then((a) => { app.value = a; }, () => {});
  admin.system().then((s) => { sys.value = s; }, () => {});
});
const flag = (k: 'thumbs' | 'video') => computed({ get: () => !!app.value?.previews[k], set: (v: boolean) => {
  app.value!.previews[k] = v;
  admin.saveApp({ previews: { [k]: v } }).then(() => toast(c('saved')), () => toast(c('notSaved'), 'warn'));
} });
const thumbs = flag('thumbs'), video = flag('video');
</script>

<template>
  <Card :title="c('list.bars')">
    <FieldRow :label="c('list.side')" :hint="c('list.sideTip')"><Toggle v-model="P.side" /></FieldRow>
    <FieldRow :label="c('list.fkeys')" :hint="c('list.fkeysTip')"><Toggle v-model="P.fkeys" /></FieldRow>
    <FieldRow :label="c('list.quickview')" :hint="c('list.quickviewTip')"><Toggle id="a-qv" v-model="quickview" /></FieldRow>
  </Card>
  <Card :title="c('list.refresh')">
    <FieldRow :label="c('list.live')" :hint="c('list.liveTip')"><Toggle v-model="P.liveRefresh" data-pref="liveRefresh" /></FieldRow>
  </Card>
  <Card v-if="app" :title="c('list.media')">
    <FieldRow :label="c('list.thumbs')" :hint="c('list.thumbsTip')"><Toggle v-model="thumbs" data-it="thumbs" /></FieldRow>
    <FieldRow :label="c('list.video')" :hint="c('list.videoTip')"><Toggle v-model="video" data-it="videoPreview" /></FieldRow>
    <FieldRow label="ffmpeg" :hint="c(sys?.deployment === 'desktop' ? 'list.ffmpegDesktopTip' : 'list.ffmpegTip')"><Pill class="mono">{{ sys ? toolLine(sys.tools.ffmpeg) : '' }}</Pill></FieldRow>
  </Card>
</template>
