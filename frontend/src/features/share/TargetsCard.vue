<script setup lang="ts">
// The places links can go through, which only an admin connects. The default carries its pill once there is a choice.
import { Button, Card, ConnectionRow, EmptyState, Pill, type ConnectionAction } from '@glimstone/vue';
import { computed, onMounted, ref } from 'vue';
import { admin, type ShareTarget } from '@/api/admin';
import { toast } from '@/core/toast';
import { loadMarks } from '@/features/config/remotes';
import { remotes } from '@/features/remotes/store';
import { t } from '@/i18n';
import { emptyArt } from '@/ui/art/empty';
import { houseAsk } from '@/ui/house/ask';
import { scene } from '@/ui/house/scenes';
import ConnectWin from './ConnectWin.vue';
import { shownTarget, tileMark, whyNot } from './targets';
import { vButtonRow } from '@/ui/buttonRow';

const targets = ref<ShareTarget[]>([]);
const load = async () => {
  const [list] = await Promise.all([admin.shareTargets(), loadMarks()]);
  targets.value = list;
};
const rows = computed(() => targets.value.map((x) => ({ ...x, ...shownTarget(x, remotes.list) })));
type Row = (typeof rows.value)[number];
const ownGone = computed(() => !targets.value.some((x) => x.kind === 'own'));
const connecting = ref(false);
onMounted(() => { load().catch(() => {}); });

const rowText = computed(() => ({ test: '', edit: '', remove: t('share.targets.disconnect') }));
const actionsOf = (x: Row): ConnectionAction[] => (rows.value.length > 1 && !x.default
  ? [{ id: 'default', label: t('share.targets.makeStandard'), labelKey: 'IconStar', onClick: () => { void makeDefault(x); } }]
  : []);

// A refusal reads in the words the share window uses for the same code.
const tried = <T>(p: Promise<T>) => p.catch((e: unknown) => { toast(whyNot(e), 'warn'); return null; });
async function makeDefault(x: Row) {
  const list = await tried(admin.defaultShareTarget(x.id));
  if (!list) return;
  targets.value = list;
  toast(t('share.targets.isStandard', { name: x.title }));
}
function disconnect(x: Row) {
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
    <div v-if="rows.length" class="a-conns">
      <ConnectionRow v-for="x in rows" :key="x.id" :name="x.title" :mark="tileMark(x.brand)" :status="x.sub" :data-target="x.id"
        :text="rowText" :actions="actionsOf(x)" @remove="disconnect(x)">
        <template #badges><Pill v-if="rows.length > 1 && x.default">{{ t('share.targets.standard') }}</Pill></template>
      </ConnectionRow>
    </div>
    <EmptyState v-else nested :glyph="emptyArt('link')" :title="t('share.targets.none')" />
    <div v-button-row :class="rows.length ? 'a-foot' : 'glim-empty-foot'"><Button data-add :label="t('share.targets.add')" label-key="IconAdd" @click="connecting = true" /></div>
  </Card>
  <ConnectWin v-if="connecting" :own-gone="ownGone" @added="load" @close="connecting = false" />
</template>
