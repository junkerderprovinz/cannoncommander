<script setup lang="ts">
import { BrandMark, Button, Card, EmptyState, ListRow, Pill } from '@glimstone/vue';
import { computed, onMounted, ref } from 'vue';
import { admin, type Share, type ShareTarget } from '@/api/admin';
import { DAY, now } from '@/core/format';
import { G, glyphComponent } from '@/core/glyphs';
import { toast } from '@/core/toast';
import { win } from '@/core/windows';
import { useUser } from '@/stores/user';
import { ago, c, cn } from '@/features/config/shared';
import { remotes } from '@/features/remotes/store';
import ConnectWin from '@/features/share/ConnectWin.vue';
import { shownRef, shownTarget, whyNot } from '@/features/share/targets';
import { t } from '@/i18n';
import { houseAsk } from '@/ui/house/ask';
import { scene } from '@/ui/house/scenes';
import { copyText, rowAction, rowMenu } from '@/ui/kit';
import ShareWin from '../wins/ShareWin.vue';
import { emptyArt } from '@/ui/art/empty';
import { loadMarks } from '../remotes';

const isAdmin = useUser().admin();
const shares = ref<Share[]>([]);
const load = async () => { shares.value = await admin.shares(isAdmin); };

// The places links can go through, which only an admin connects. The default carries its pill once there is a choice.
const targets = ref<ShareTarget[]>([]);
const loadTargets = async () => {
  const [list] = await Promise.all([admin.shareTargets(), loadMarks()]);
  targets.value = list;
};
const rows = computed(() => targets.value.map((x) => ({ ...x, ...shownTarget(x, remotes.list) })));
const connecting = ref(false);
onMounted(() => {
  load().catch(() => {});
  if (isAdmin) loadTargets().catch(() => {});
});

// A refusal reads in the words the share window uses for the same code.
const tried = <T>(p: Promise<T>) => p.catch((e: unknown) => { toast(whyNot(e), 'warn'); return null; });
async function makeDefault(x: ShareTarget & { title: string }) {
  const list = await tried(admin.defaultShareTarget(x.id));
  if (!list) return;
  targets.value = list;
  toast(t('share.targets.isStandard', { name: x.title }));
}
function disconnect(x: ShareTarget & { title: string }) {
  houseAsk({
    art: scene('removeremote'), head: t('share.targets.disconnectAsk', { name: x.title }), sub: t('share.targets.disconnectText', { name: x.title }),
    verb: t('share.targets.disconnect'), g: 'IconUnlink', sure: t('share.targets.sure'),
    run: async () => {
      if (!(await tried(admin.removeShareTarget(x.id).then(() => true)))) return;
      await loadTargets();
      toast(t('share.targets.disconnected', { name: x.title }));
    },
  });
}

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
  <Card v-if="isAdmin" :title="t('share.targets.title')" :hint="t('share.targets.hint')">
    <div class="a-list">
      <ListRow v-for="x in rows" :key="x.id" :name="x.title" :meta="x.sub" steady :data-target="x.id"
        :action="rows.length > 1 && !x.default ? rowAction([t('share.targets.makeStandard'), 'IconStar', () => makeDefault(x)]) : undefined"
        :remove="x.kind === 'own' ? undefined : rowAction([t('share.targets.disconnect'), 'IconUnlink', () => disconnect(x)])">
        <template #tile>
          <BrandMark v-if="x.brand.svg" :svg="x.brand.svg" />
          <img v-else-if="x.brand.img" class="cs-mark" :src="x.brand.img" alt="" />
          <component :is="glyphComponent(x.brand.glyph)" v-else />
        </template>
        <template #badges><Pill v-if="rows.length > 1 && x.default">{{ t('share.targets.standard') }}</Pill></template>
      </ListRow>
    </div>
    <div class="a-foot"><Button data-add :label="t('share.targets.add')" label-key="IconAdd" @click="connecting = true" /></div>
  </Card>
  <ConnectWin v-if="connecting" @added="loadTargets" @close="connecting = false" />
</template>
