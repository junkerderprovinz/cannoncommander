<script setup lang="ts">
// A saved mail on a sheet of paper: subject, sender, recipients and time above the text. The HTML of a mail keeps
// its layout but loads nothing, so no picture tells the sender that the mail was opened.
import DOMPurify from 'dompurify';
import { computed, onMounted, ref } from 'vue';
import { locale, t } from '@/i18n';
import { rawUrl } from '../content';
import { ext, joinPath } from '../kinds';
import { type Mail, readEml, readMsg } from '../mail';
import type { REmits, RProps } from './types';

const props = defineProps<RProps>();
const emit = defineEmits<REmits & { (e: 'failed'): void }>();
const mail = ref<Mail | null>(null);

const html = computed(() => {
  if (!mail.value?.html) return '';
  const box = document.createElement('template');
  box.innerHTML = DOMPurify.sanitize(mail.value.html, { FORBID_TAGS: ['style', 'link', 'img', 'picture', 'video', 'audio', 'iframe'] });
  for (const el of box.content.querySelectorAll('[background], [style*="url("]')) {
    el.removeAttribute('background');
    el.removeAttribute('style');
  }
  return box.innerHTML;
});
const rows = computed(() => {
  const m = mail.value;
  if (!m) return [];
  const date = m.date?.toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) ?? '';
  return ([['from', m.from], ['to', m.to], ['cc', m.cc], ['date', date], ['files', m.files.join(', ')]] as const).filter(([, v]) => v);
});

onMounted(async () => {
  try {
    const res = await fetch(rawUrl(joinPath(props.folder, props.n.name)));
    if (!res.ok) throw new Error(String(res.status));
    const data = new Uint8Array(await res.arrayBuffer());
    mail.value = ext(props.n.name) === 'msg' ? readMsg(data) : readEml(data);
    emit('info', t('viewer.mail.info'));
  } catch {
    emit('failed');
  }
});
</script>

<template>
  <div :class="{ 'cv-pages': !compact }">
    <div class="cv-paper" :class="{ flow: !compact }">
      <div v-if="mail" class="pg">
        <h1>{{ mail.subject }}</h1>
        <dl class="meta">
          <template v-for="[k, v] in rows" :key="k"><dt>{{ t(`viewer.mail.${k}`) }}</dt><dd>{{ v }}</dd></template>
        </dl>
        <div v-if="html" class="mail-html" v-html="html"></div>
        <p v-else class="mail-text">{{ mail.text }}</p>
      </div>
    </div>
  </div>
</template>
