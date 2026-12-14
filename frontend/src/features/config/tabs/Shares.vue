<script setup lang="ts">
import { Card, CopyField, EmptyState, FieldRow, ListRow, Pill, Toggle } from '@glimstone/vue';
import { computed, onMounted, ref } from 'vue';
import { admin, type AppSettings, type Share } from '@/api/admin';
import { DAY, now } from '@/core/format';
import { G } from '@/core/glyphs';
import { toast } from '@/core/toast';
import { win } from '@/core/windows';
import { useUser } from '@/stores/user';
import { ago, c, cn } from '@/features/config/shared';
import { remotes } from '@/features/remotes/store';
import { shownRef } from '@/features/share/targets';
import { t } from '@/i18n';
import { copyText, copyWords, rowAction, rowMenu } from '@/ui/kit';
import ShareWin from '../wins/ShareWin.vue';
import { emptyArt } from '@/ui/art/empty';

const isAdmin = useUser().admin();
const shares = ref<Share[]>([]);
const load = async () => { shares.value = await admin.shares(isAdmin); };

// WebDAV hands out the same files under the same users and rules, so it is switched on beside the links.
const app = ref<AppSettings | null>(null);
const webdav = computed({ get: () => !!app.value?.webdav, set: (v: boolean) => {
  app.value!.webdav = v;
  admin.saveApp({ webdav: v }).then(() => toast(c('saved')), () => toast(c('notSaved'), 'warn'));
} });
const webdavUrl = new URL('dav/', location.origin + import.meta.env.BASE_URL).href;
onMounted(() => {
  load().catch(() => {});
  if (isAdmin) admin.app().then((a) => { app.value = a; }, () => {});
});

const name = (s: Share) => s.name || s.paths[0]?.split('/').pop() || s.slug;
const glyph = (s: Share) => (s.kind === 'collection' ? 'IconCollector' : s.kind === 'file' ? 'IconFile' : 'IconFolder');
const left = (s: Share) => (s.expires == null ? null : s.expires - now());

// A revoked link is only taken off the list at first, so Rückgängig brings it back as it was. The server forgets it
// once the note is gone.
function revoke(s: Share) {
  shares.value = shares.value.filter((x) => x !== s);
  const later = setTimeout(() => { admin.deleteShare(s.id).catch(() => load()); }, 4000);
  toast(c('shares.revoked', { name: name(s) }), 'ok', { label: c('undo'), run: () => { clearTimeout(later); load(); } });
}
const edit = (s: Share) => win({ title: c('shares.share'), house: 'form', body: ShareWin, props: { share: s, saved: load } });
</script>

<template>
  <Card :title="c('shares.title')">
    <div v-if="shares.length" class="a-list">
      <ListRow v-for="(s, i) in shares" :key="s.id" :name="name(s)" :tip="s.paths.join(', ')" :data-open="i"
        :action="s.url ? rowAction([c('shares.copyLink'), 'IconCopy', () => copyText(s.url)]) : undefined"
        :menu="rowMenu(!s.target && [c('edit'), 'IconPencil', () => edit(s)], [c('shares.revoke'), 'IconUnlink', () => revoke(s)])" @click="s.target || edit(s)">
        <template #tile><G :n="glyph(s)" /></template>
        <template #badges>
          <Pill v-if="s.state === 'exhausted'" tone="state">{{ c('shares.exhausted') }}</Pill>
          <Pill v-else-if="s.state === 'expired' || (left(s) ?? 0) < 0" tone="state">{{ c('shares.expired') }}</Pill>
          <Pill v-else-if="left(s) == null">{{ c('shares.noExpiry') }}</Pill>
          <Pill v-else :tone="left(s)! < 3 * DAY ? 'warn' : 'neutral'">{{ ago(s.expires!) }}</Pill>
          <Pill v-if="s.password">{{ c('shares.password') }}</Pill>
          <Pill v-if="s.limit" class="glim-num">{{ cn(s.limit, 'shares.limit') }}</Pill>
          <Pill v-if="s.target">{{ shownRef(s.target, remotes.list).title }}</Pill>
          <Pill v-if="s.state === 'pending'" tone="state">{{ t('share.out.pending') }}</Pill>
          <Pill v-else-if="!s.target" class="glim-num">{{ cn(s.views, 'shares.views') }}</Pill>
        </template>
      </ListRow>
    </div>
    <EmptyState v-else nested :glyph="emptyArt('link')" :title="c('shares.none')" />
  </Card>
  <Card v-if="app" title="WebDAV">
    <FieldRow :label="c('shares.webdav')" :hint="c('shares.webdavTip')"><Toggle v-model="webdav" data-it="webdav" /></FieldRow>
    <FieldRow v-if="webdav" :label="c('shares.address')"><CopyField data-dav width="grow" :value="webdavUrl" :label="c('shares.address')" :text="copyWords()" /></FieldRow>
  </Card>
</template>
