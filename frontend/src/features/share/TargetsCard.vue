<script setup lang="ts">
// The places links can go through, which only an admin connects. The default carries its pill once there is a choice.
import { BrandMark, Button, Card, ListRow, Pill } from '@glimstone/vue';
import { computed, onMounted, ref } from 'vue';
import { admin, type ShareTarget } from '@/api/admin';
import { glyphComponent } from '@/core/glyphs';
import { toast } from '@/core/toast';
import { loadMarks } from '@/features/config/remotes';
import { remotes } from '@/features/remotes/store';
import { t } from '@/i18n';
import { houseAsk } from '@/ui/house/ask';
import { scene } from '@/ui/house/scenes';
import { rowAction } from '@/ui/kit';
import ConnectWin from './ConnectWin.vue';
import { shownTarget, whyNot } from './targets';

const targets = ref<ShareTarget[]>([]);
const load = async () => {
  const [list] = await Promise.all([admin.shareTargets(), loadMarks()]);
  targets.value = list;
};
const rows = computed(() => targets.value.map((x) => ({ ...x, ...shownTarget(x, remotes.list) })));
const connecting = ref(false);
onMounted(() => { load().catch(() => {}); });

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
      await load();
      toast(t('share.targets.disconnected', { name: x.title }));
    },
  });
}
</script>

<template>
  <Card :title="t('share.targets.title')" :hint="t('share.targets.hint')">
    <div class="a-list">
      <ListRow v-for="x in rows" :key="x.id" :name="x.title" :meta="x.sub" steady :data-target="x.id"
        :action="rows.length > 1 && !x.default ? rowAction([t('share.targets.makeStandard'), 'IconStar', () => makeDefault(x)]) : undefined"
        :remove="x.kind === 'own' ? undefined : rowAction([t('share.targets.disconnect'), 'IconUnlink', () => disconnect(x)])">
        <template #tile>
          <BrandMark v-if="x.brand.mark" :svg="x.brand.mark.svg" />
          <component :is="glyphComponent(x.brand.glyph)" v-else />
        </template>
        <template #badges><Pill v-if="rows.length > 1 && x.default">{{ t('share.targets.standard') }}</Pill></template>
      </ListRow>
    </div>
    <div class="a-foot"><Button data-add :label="t('share.targets.add')" label-key="IconAdd" @click="connecting = true" /></div>
  </Card>
  <ConnectWin v-if="connecting" @added="load" @close="connecting = false" />
</template>
