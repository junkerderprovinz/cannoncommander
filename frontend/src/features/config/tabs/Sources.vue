<script setup lang="ts">
import { Button, Card, EmptyState, FieldRow, ListRow, Pill } from '@glimstone/vue';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { admin, type Device, type IndexState, type Source } from '@/api/admin';
import { run } from '@/core/actions';
import { fmtSize } from '@/core/format';
import { G } from '@/core/glyphs';
import { prefs } from '@/core/prefs';
import { toast } from '@/core/toast';
import { go } from '@/core/views';
import { win } from '@/core/windows';
import { ago, attempt, c, cn, fail, refusal, soon } from '@/features/config/shared';
import DriveNameField from '@/files/DriveNameField.vue';
import { namingDrive, renameDrive, sourceDrive } from '@/files/driveNames';
import { t } from '@/i18n';
import { houseAsk } from '@/ui/house/ask';
import { scene } from '@/ui/house/scenes';
import { rowAction, rowMenu } from '@/ui/kit';
import SourceWin from '../wins/SourceWin.vue';
import { emptyArt } from '@/ui/art/empty';
import { vButtonRow } from '@/ui/buttonRow';

const sources = ref<Source[]>([]);
const devices = ref<Device[]>([]);
const states = ref<IndexState[]>([]);
const restartNeeded = ref(false);
let poll: ReturnType<typeof setInterval> | undefined;

const stateOf = (s: Source) => states.value.find((x) => x.source === s.name);
const busy = (st?: IndexState) => !!st && (st.status === 'indexing' || !!st.job);

async function load() {
  const [list, ix] = await Promise.all([admin.sources(), admin.index()]);
  const was = states.value.filter(busy).map((x) => x.source);
  sources.value = list.sources;
  devices.value = list.devices;
  restartNeeded.value = list.restartNeeded;
  states.value = ix;
  for (const st of ix) if (was.includes(st.source) && !busy(st)) toast(c('sources.indexed', { name: st.source }));
  clearInterval(poll);
  // Indexing runs as a job on the server, and the list looks again until no source is busy.
  if (ix.some(busy)) poll = setInterval(() => load().catch(() => {}), 1500);
}
onMounted(() => { load().catch(() => {}); });
onBeforeUnmount(() => clearInterval(poll));

const glyph = (s: Source) => (s.path === '/boot' ? 'IconFlash' : s.path.startsWith('/remotes') ? 'IconCloud' : 'IconDatabase');
const hasIndex = (s: Source) => s.indexed && !!stateOf(s) && stateOf(s)!.status !== 'off';

function every(seconds: number) {
  const min = Math.round(seconds / 60);
  return min < 60 ? cn(min, 'sources.everyMinutes') : cn(Math.round(min / 60), 'sources.everyHours');
}
function rowTip(s: Source) {
  const st = stateOf(s);
  if (!hasIndex(s) || !st?.scanEverySeconds) return null;
  return c('sources.planTip', { every: every(st.scanEverySeconds) });
}

// The scheduler plans per source, so the card names the soonest run and the latest one.
const next = computed(() => Math.min(...states.value.map((x) => x.nextScan ?? Infinity)));
const last = computed(() => Math.max(0, ...states.value.map((x) => x.lastIndexed ?? 0)) || null);

async function reindex(s?: Source) {
  if (s && busy(stateOf(s))) return;
  if (!(await attempt(admin.reindex(s?.name)))) return;
  toast(s ? c('sources.reading', { name: s.name }) : c('sources.readingAll'), 'ok', { label: c('sources.jobs'), run: () => run('jobs') });
  await load();
}

// A source is read again only once it has an index and nothing reads it at the moment. One that is a whole drive can
// give the drive a name of its own.
function sourceMenu(s: Source) {
  const drive = sourceDrive(s.path);
  return rowMenu(
    hasIndex(s) && !busy(stateOf(s)) && [c('sources.reindex'), 'IconRefresh', () => reindex(s)],
    !!drive && [t('drives.rename'), 'IconPencil', () => renameDrive(drive, 'sources')],
    [c('remove'), 'IconTrash', () => remove(s)],
  );
}
const driveLabel = (s: Source) => {
  const drive = sourceDrive(s.path);
  return drive && prefs.driveNames[drive];
};
const naming = (s: Source) => {
  const drive = sourceDrive(s.path);
  return drive && namingDrive(drive, 'sources') ? drive : null;
};
function edit(s: Source | null) {
  win({ title: s ? c('sources.edit') : c('sources.add'), house: 'form', body: SourceWin, props: { source: s, all: sources.value, saved: load } });
}
function remove(s: Source) {
  if (sources.value.length === 1) return fail(c('sources.keepOne'));
  houseAsk({
    art: scene('removesource'), head: c('sources.removeAsk', { name: s.name }), sub: c('sources.removeSub', { path: s.path }),
    verb: c('remove'), g: 'IconTrash', sure: t('core.sureRemove'),
    run: async () => {
      if (!(await attempt(admin.saveSources(sources.value.filter((x) => x !== s)), null, refusal))) return;
      await load();
      toast(c('removed', { name: s.name }));
    },
  });
}
</script>

<template>
  <Card :title="c('sources.title')">
    <div v-if="sources.length" class="a-list">
      <ListRow v-for="(s, i) in sources" :key="s.path" :name="s.name" :tip="rowTip(s)" :data-open="i" :action="rowAction([c('edit'), 'IconPencil', () => edit(s)])" :menu="sourceMenu(s)" @click="edit(s)">
        <template #tile><G :n="glyph(s)" /></template>
        <template #badges>
          <Pill class="mono">{{ s.path }}</Pill>
          <DriveNameField v-if="naming(s)" :path="naming(s)!" />
          <Pill v-else-if="driveLabel(s)">{{ driveLabel(s) }}</Pill>
          <Pill v-if="busy(stateOf(s))" class="run">{{ c('sources.readingPill') }}</Pill>
          <template v-else-if="hasIndex(s)"><Pill>{{ fmtSize(stateOf(s)!.size) }}</Pill><Pill class="glim-num">{{ cn(stateOf(s)!.files, 'sources.files') }}</Pill></template>
          <Pill v-else tone="state">{{ c('sources.noIndex') }}</Pill>
          <Pill v-if="s.readOnly" tone="state">{{ c('sources.readOnly') }}</Pill>
        </template>
      </ListRow>
    </div>
    <EmptyState v-else nested :glyph="emptyArt('database')" :title="c('sources.none')" />
    <FieldRow v-if="restartNeeded" :label="c('sources.restart')" :hint="c('sources.restartTip')">
      <Pill tone="warn">{{ c('sources.restartPill') }}</Pill><Button :label="c('sources.toRestart')" label-key="IconRefresh" @click="go('settings', 'system')" />
    </FieldRow>
    <div v-button-row class="a-foot"><Button data-add :label="c('sources.add')" label-key="IconAdd" @click="edit(null)" /></div>
  </Card>
  <Card v-if="devices.length" :title="c('sources.devices')">
    <div class="a-list">
      <ListRow v-for="d in devices" :key="d.path" :name="d.name" :tip="c('sources.devicesTip')" :data-device="d.path">
        <template #tile><G n="IconZFS" /></template>
        <template #badges>
          <Pill class="mono">{{ d.path }}</Pill><Pill tone="state">{{ c('sources.adminsOnly') }}</Pill><Pill tone="state">{{ c('sources.noIndex') }}</Pill>
        </template>
      </ListRow>
    </div>
  </Card>
  <Card :title="c('sources.index')">
    <FieldRow :label="c('sources.every')" :hint="c('sources.everyTip')"><Pill>{{ Number.isFinite(next) ? c('sources.nextRun', { when: soon(next) }) : c('sources.notPlanned') }}</Pill></FieldRow>
    <FieldRow :label="c('sources.last')"><Pill>{{ last ? ago(last) : c('sources.never') }}</Pill><Button data-reindexall :label="c('sources.reindexAll')" label-key="IconRefresh" @click="reindex()" /></FieldRow>
  </Card>
</template>
