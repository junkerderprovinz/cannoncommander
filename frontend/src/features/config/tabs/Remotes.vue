<script setup lang="ts">
import { segItems } from '@/ui/kit';
import { Card, ConnectionRow, EmptyState, FieldRow, Pill, Selector, Toggle, type ConnectionAction, type ConnectionTest } from '@glimstone/vue';
import { computed, onMounted, reactive, ref, shallowRef } from 'vue';
import { admin, type AppSettings, type Provider, type Rclone, type Remote, type RemoteTest, type Tool } from '@/api/admin';
import { glyphComponent } from '@/core/glyphs';
import { toast } from '@/core/toast';
import { attempt, c, refusal, toolLine } from '@/features/config/shared';
import { t } from '@/i18n';
import { houseAsk } from '@/ui/house/ask';
import { scene } from '@/ui/house/scenes';
import { reloadRemotes, remoteError } from '@/features/remotes/store';
import { EMPTY_ART } from '@glimstone/core';
import { type AddKind, loadCatalog, markOf, remoteKind, testVerdict } from '../remotes';
import RemoteWin from '../wins/RemoteWin.vue';
import { emptyArt } from '@/ui/art/empty';

type Mounting = AppSettings['remotes'];
const remotes = ref<Remote[]>([]);
const mounting = ref<Mounting | null>(null);
// The container brings rclone along. On a computer of one's own it has to be installed first.
const rclone = ref<Rclone | null>(null), rcloneTool = ref<Tool | null>(null);
// The products give each row its name and logo. Until rclone answers, a row says its rclone type.
const providers = ref<Provider[]>([]);
const load = async () => { ({ remotes: remotes.value, rclone: rclone.value } = await admin.remotes()); };
const markFor = (r: Remote) => {
  const m = markOf(providers.value.some((p) => p.id === r.provider) ? r.provider! : '');
  return m.mark ?? glyphComponent(m.glyph);
};
onMounted(() => {
  load().then(() => { if (rclone.value?.running) loadCatalog().then((c) => { providers.value = c.providers; }, () => {}); }, () => {});
  admin.app().then((a) => { mounting.value = a.remotes; }, () => {});
  admin.system().then((s) => { rcloneTool.value = s.tools.rclone ?? null; }, () => {});
});

function saveRc(change: Partial<Mounting>) {
  if (!mounting.value) return;
  mounting.value = { ...mounting.value, ...change };
  admin.saveApp({ remotes: change }).then(() => toast(c('saved')), () => toast(c('notSaved'), 'warn'));
}
const automount = computed({ get: () => mounting.value?.automount ?? true, set: (v: boolean) => saveRc({ automount: v }) });
const cache = computed({ get: () => mounting.value?.cache ?? 'writes', set: (v: Mounting['cache']) => saveRc({ cache: v }) });
const cacheSize = computed({ get: () => mounting.value?.cacheSize ?? 50, set: (v: number) => saveRc({ cacheSize: v }) });

// The remotes being mounted or unmounted right now, by name.
const switching = reactive<Record<string, boolean>>({});
async function mount(r: Remote) {
  switching[r.name] = true;
  const done = await attempt(admin.mountRemote(r.name, !r.mounted), null, refusal);
  switching[r.name] = false;
  if (!done) return load();
  await load();
  void reloadRemotes();
  toast(r.mounted ? c('remotes.unmounted', { name: r.name }) : c('remotes.mounted', { name: r.name }));
}
// The last test of each remote, by name, which the row's Test button wears.
const tests = reactive<Record<string, ConnectionTest>>({});
async function test(r: Remote) {
  tests[r.name] = { busy: true };
  const got = await admin.testRemote({ name: r.name, type: r.type, path: r.path, mount: r.mount, params: { ...(r.params ?? {}) } })
    .catch((e: unknown): RemoteTest => ({ ok: false, entries: 0, refused: e instanceof Error ? e.message : String(e) }));
  // A question from rclone's setup is answered in the remote's own window.
  tests[r.name] = got.question ? { tone: 'danger', title: c('remotes.notConnected') } : { tone: got.ok ? 'ok' : 'danger', title: testVerdict(got, r.path) };
}
const rowText = computed(() => ({ test: c('test'), edit: c('edit'), remove: c('remove') }));
const actionsOf = (r: Remote): ConnectionAction[] => [{
  id: 'mount', label: r.mounted ? c('remotes.unmount') : c('remotes.mount'), labelKey: r.mounted ? 'IconUnlink' : 'IconLink',
  busy: switching[r.name], onClick: () => { void mount(r); },
}];

// The remote in the window, null for a new one, which starts from the kind its tile picked.
const editing = shallowRef<{ remote: Remote | null; kind?: AddKind } | null>(null);
const edit = (r: Remote | null, kind?: AddKind) => { editing.value = { remote: r, kind }; };
const KINDS = computed(() => [
  { kind: 'cloud' as const, art: EMPTY_ART['empty-cloud'], title: c('remotes.cloudTile'), sub: c('remotes.cloudSub') },
  { kind: 'storage' as const, art: EMPTY_ART['empty-storage'], title: c('remotes.g.storage'), sub: c('remotes.storageSub') },
  { kind: 'protocol' as const, art: EMPTY_ART['empty-protocol'], title: c('remotes.serverTile'), sub: c('remotes.serverSub') },
]);
function saved() {
  void load();
  void reloadRemotes();
}
function remove(r: Remote) {
  houseAsk({
    art: scene('removeremote'), head: c('remotes.removeAsk', { name: r.name }),
    sub: [c('remotes.removeText1', { name: r.name }), c('remotes.removeText2', { type: remoteKind(r, providers.value) })].join(' '),
    verb: c('remove'), g: 'IconTrash', sure: t('core.sureRemove'),
    run: async () => {
      if (!(await attempt(admin.deleteRemote(r.name)))) return;
      await load();
      void reloadRemotes();
      toast(c('removed', { name: r.name }));
    },
  });
}
</script>

<template>
  <Card :title="c('remotes.add')" :hint="rclone && !rclone.installed ? c('remotes.noRcloneHint') : undefined">
    <EmptyState v-if="rclone && !rclone.installed" nested :glyph="emptyArt('cloud')" :title="c('remotes.noRclone')" />
    <div v-else class="glim-choice-grid">
      <button v-for="k in KINDS" :key="k.kind" type="button" class="glim-choice glim-choice--stacked" :data-add="k.kind" @click="edit(null, k.kind)">
        <span class="glim-choice-art" v-html="k.art" />
        <span><span class="glim-choice-title">{{ k.title }}</span><span class="glim-choice-sub">{{ k.sub }}</span></span>
      </button>
    </div>
  </Card>
  <Card v-if="remotes.length" :title="c('remotes.title')">
    <div class="a-conns">
      <ConnectionRow v-for="r in remotes" :key="r.name" :name="r.name" :mark="markFor(r)" :status="remoteKind(r, providers)" :test="tests[r.name]"
        :text="rowText" :actions="actionsOf(r)" @test="test(r)" @edit="edit(r)" @remove="remove(r)">
        <template #badges>
          <Pill v-if="r.error" tone="warn" :title="c('remotes.mountFailed', { error: remoteError(r) })">{{ c('remotes.failedPill') }}</Pill>
          <Pill v-else-if="!r.mounted" tone="state">{{ c('remotes.unmountedPill') }}</Pill>
          <Pill v-if="r.programs" tone="warn" :title="c('remotes.startsProgramTip', { options: r.programs.join(', ') })">{{ c('remotes.startsProgram', { options: r.programs.join(', ') }) }}</Pill>
        </template>
        <p class="a-conn-path mono">{{ r.mount }}</p>
      </ConnectionRow>
    </div>
  </Card>
  <Card :title="c('remotes.mounting')">
    <FieldRow label="rclone" :hint="c('remotes.rcloneTip')"><Pill class="mono">{{ rcloneTool ? toolLine(rcloneTool) : '' }}</Pill></FieldRow>
    <FieldRow :label="c('remotes.automount')" :hint="c('remotes.automountTip')"><Toggle v-model="automount" /></FieldRow>
    <FieldRow :label="c('remotes.cache')" :hint="c('remotes.cacheTip')"><Selector v-model="cache" :items="segItems([['off', c('remotes.cacheOff')], ['writes', c('remotes.cacheWrites')], ['full', c('remotes.cacheFull')]])" size="sm" activation="manual" inline button-height /></FieldRow>
    <FieldRow v-if="cache !== 'off'" :label="c('remotes.atMost')" :hint="c('remotes.atMostTip')"><Selector v-model="cacheSize" :items="segItems([[10, '10 GB'], [50, '50 GB'], [200, '200 GB']])" size="sm" activation="manual" inline button-height /></FieldRow>
  </Card>
  <RemoteWin v-if="editing" :remote="editing.remote" :kind="editing.kind" :all="remotes" @saved="saved" @close="editing = null" />
</template>
