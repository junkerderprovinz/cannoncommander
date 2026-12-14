<script setup lang="ts">
// The office server is a choice: none uses the built-in previews, OnlyOffice and Euro-Office share one connection,
// Collabora speaks WOPI. A server Docker runs here connects from its tile. ArrowLoop takes folder pairs as recurring jobs and sees the shares under paths of its own.
import { Button, Card, ConnectionRow, EmptyState, FieldRow, IconButton, PasswordField, Pill, TextField, type ConnectionTest } from '@glimstone/vue';
import { computed, onMounted, reactive, ref } from 'vue';
import { lazyComponent } from '@/core/lazy';
import { admin, type AppChange, type AppSettings, type FoundOffice, type IntegrationResult, type OfficeKind } from '@/api/admin';
import { G, glyphComponent } from '@/core/glyphs';
import { host } from '@/core/host';
import { toast } from '@/core/toast';
import { OFFICE_MARKS, OFFICE_NAMES as suites } from '@/features/config/officeMarks';
import { c, fail } from '@/features/config/shared';
import TargetsCard from '@/features/share/TargetsCard.vue';
import { t } from '@/i18n';
import { useUser } from '@/stores/user';
import { emptyArt } from '@/ui/art/empty';
import { houseAsk } from '@/ui/house/ask';
import { scene } from '@/ui/house/scenes';
import OfficeWin, { type OfficeForm } from '../wins/OfficeWin.vue';
import { eyeWords, shake } from '@/ui/kit';

type Test = 'idle' | 'busy' | 'ok' | 'bad';
// The card carries the marks of thirty clients, which only this tab needs.
const McpCard = lazyComponent(() => import('../mcp/McpCard.vue'));
const app = ref<AppSettings | null>(null);
const isAdmin = useUser().admin();
const alToken = ref('');
const paths = ref<{ here: string; there: string }[]>([]);
const tests = reactive<Record<'office' | 'arrowloop', Test>>({ office: 'idle', arrowloop: 'idle' });
const alBtn = ref<InstanceType<typeof Button> | null>(null);
const pathsEl = ref<HTMLElement | null>(null);

function take(a: AppSettings) {
  app.value = a;
  paths.value = Object.entries(a.arrowloop.paths ?? {}).map(([here, there]) => ({ here, there }));
}
onMounted(() => {
  admin.app().then(take, () => {});
  admin.foundOffices().then((f) => { found.value = f.servers; }, () => {});
});

async function save(change: AppChange, note = c('saved')) {
  try {
    const got = await admin.saveApp(change);
    if (app.value) { app.value.office.secretSet = got.office.secretSet; app.value.arrowloop.tokenSet = got.arrowloop.tokenSet; }
    toast(note);
    return true;
  } catch {
    toast(c('notSaved'), 'warn');
    return false;
  }
}

const office = computed(() => app.value?.office);
const connected = computed(() => (office.value && office.value.kind !== 'none' ? office.value as { kind: Exclude<OfficeKind, 'none'>; url: string; secretSet: boolean } : null));
// The servers Docker runs next to this one, which connect from their tile.
const found = ref<FoundOffice[]>([]);
// The window opens on the tiles, or on the connected server's address to edit it.
const picking = ref<'pick' | 'edit' | null>(null);
const rowText = computed(() => ({ test: c('test'), edit: c('edit'), remove: c('remove') }));
const verdict = ref('');
const officeTest = computed<ConnectionTest>(() => {
  const s = tests.office;
  return s === 'busy' ? { busy: true } : s === 'idle' ? {} : { tone: s === 'ok' ? 'ok' : 'danger', title: s === 'ok' ? c('remotes.connected') : verdict.value };
});

async function saveOffice(f: OfficeForm) {
  const o = app.value!.office, name = suites[f.kind];
  if (!(await save({ office: { kind: f.kind, url: f.url, ...(f.secret ? { secret: f.secret } : {}) } }, c('integrations.connectedTo', { name })))) return;
  Object.assign(o, { kind: f.kind, url: f.url });
  picking.value = null;
  await test('office', f.secret);
}

// A container's secret travels from Docker into the settings on the server. Where Docker does not know it, the
// window asks for it.
async function join(s: FoundOffice) {
  const o = app.value!.office, name = suites[s.kind];
  try {
    const got = await admin.connectOffice(s.id!);
    Object.assign(o, got.office);
    tests.office = got.result.ok ? 'ok' : 'bad';
    verdict.value = got.result.ok ? '' : why(got.result, 'office');
    if (got.result.ok) toast(c('integrations.connectedTo', { name }));
    else if (got.result.reachable && got.result.token === 'missing') picking.value = 'edit';
    else toast(s.wopi === 'blocked' ? c('integrations.wopiBlocked', { address: s.allow ?? '' }) : verdict.value, 'warn');
  } catch {
    toast(c('notSaved'), 'warn');
  }
}

function removeOffice() {
  const name = suites[connected.value!.kind];
  houseAsk({
    art: scene('removeremote'), head: c('integrations.removeOfficeAsk', { name }), sub: c('integrations.removeOfficeText'),
    verb: c('remove'), g: 'IconTrash', sure: t('core.sureRemove'),
    run: async () => {
      if (!(await save({ office: { kind: 'none' } }, c('removed', { name })))) return;
      app.value!.office.kind = 'none';
      tests.office = 'idle';
    },
  });
}

const alAddress = computed({ get: () => app.value?.arrowloop.url ?? '', set: (url) => { app.value!.arrowloop.url = url; } });
const alTest = computed(() => tests.arrowloop);
const alTouched = () => { tests.arrowloop = 'idle'; };
const alUrl = () => alAddress.value.trim();
const saveAlUrl = () => save({ arrowloop: { url: alUrl() } });
async function saveAlToken() {
  if (!alToken.value) return;
  if (await save({ arrowloop: { token: alToken.value } })) alToken.value = '';
}
// A pair counts once both sides are filled in, so a row being typed is not saved half done.
function savePaths() {
  const out: Record<string, string> = {};
  for (const [i, p] of paths.value.entries()) {
    const here = p.here.trim().replace(/\/+$/, ''), there = p.there.trim().replace(/\/+$/, '');
    if (!here && !there) continue;
    if (!here || !there) return;
    if (!here.startsWith('/') || !there.startsWith('/')) return fail(c('integrations.fullPaths'), pathsEl.value?.querySelectorAll('.glim-field-row')[i]);
    out[here] = there;
  }
  save({ arrowloop: { paths: out } });
}
function removePath(i: number) {
  paths.value.splice(i, 1);
  savePaths();
}

const why = (r: IntegrationResult, what: 'office' | 'arrowloop') => {
  if (!r.reachable) return what === 'office' ? c('integrations.unreachable') : c('integrations.alUnreachable');
  if (r.token === 'missing') return what === 'office' ? c('integrations.wantsSecret') : c('integrations.alWantsToken');
  if (r.token === 'rejected') return what === 'office' ? c('integrations.secretWrong') : c('integrations.alTokenWrong');
  return c('integrations.notWorking');
};
async function test(what: 'office' | 'arrowloop', key = what === 'office' ? '' : alToken.value) {
  const url = what === 'office' ? office.value!.url.trim() : alUrl();
  const btn = what === 'office' ? null : alBtn.value?.el;
  if (!url) return fail(c('integrations.needUrl'), btn);
  if (!/^https?:\/\/[^/\s]+/.test(url)) return fail(c('integrations.badUrl'), btn);
  tests[what] = 'busy';
  const k = what === 'office' ? connected.value!.kind : 'arrowloop';
  const got = await admin.testIntegration(k, url, key).catch(() => null);
  tests[what] = got?.ok ? 'ok' : 'bad';
  if (got?.ok) return;
  if (what === 'office') verdict.value = got ? why(got, what) : c('notSaved');
  else shake(btn);
  toast(got ? why(got, what) : c('notSaved'), 'warn');
}
const testTone = (s: Test) => (s === 'ok' ? 'ok' : s === 'bad' ? 'danger' : 'neutral');
const testGlyph = (s: Test) => (s === 'bad' ? 'IconClose' : s === 'busy' ? 'IconRefresh' : 'IconCheck');
const testWord = (s: Test) => (s === 'ok' ? c('remotes.connected') : s === 'bad' ? c('integrations.rejected') : s === 'busy' ? c('checking') : c('test'));
</script>

<template>
  <template v-if="isAdmin && app && office">
    <Card :title="c('integrations.office')" :hint="c('integrations.officeKindTip')" data-office>
      <div v-if="connected" class="a-conns">
        <ConnectionRow :name="suites[connected.kind]" :mark="OFFICE_MARKS[connected.kind]" :status="connected.url" :text="rowText" :test="officeTest"
          @test="test('office')" @edit="picking = 'edit'" @remove="removeOffice" />
      </div>
      <template v-else>
        <EmptyState nested :glyph="emptyArt('files')" :title="c('integrations.noOffice')" />
        <div class="glim-empty-foot"><Button data-office-pick :label="c('integrations.pickOffice')" label-key="IconAdd" @click="picking = 'pick'" /></div>
      </template>
    </Card>
    <OfficeWin v-if="picking" :selected="office.kind" :url="office.url" :secret-set="office.secretSet" :edit="picking === 'edit'" :found="found"
      @join="join" @save="saveOffice" @close="picking = null" />
    <!-- A link from the desktop app would lead to 127.0.0.1, so it shares through nobody. -->
    <TargetsCard v-if="!host.desktop" />
    <Card title="ArrowLoop" :hint="c('integrations.alHint')">
      <FieldRow :label="c('integrations.address')" :hint="c('integrations.alUrlTip')">
        <TextField id="a-alurl" v-model="alAddress" placeholder="http://tower.lan:8095" width="wide" @input="alTouched" @change="saveAlUrl" />
          <Button id="a-altest" ref="alBtn" :label="testWord(alTest)" :label-key="testGlyph(alTest)" :tone="testTone(alTest)" :disabled="alTest === 'busy'" @click="test('arrowloop')" />
      </FieldRow>
      <FieldRow :label="c('integrations.alToken')" :hint="c('integrations.alTokenTip')"><PasswordField id="a-altoken" v-model="alToken" :placeholder="app?.arrowloop.tokenSet ? c('integrations.kept') : ''" @change="saveAlToken" width="wide" autocomplete="new-password" :text="eyeWords()" /></FieldRow>
      <div ref="pathsEl">
        <FieldRow v-if="!paths.length" :label="c('integrations.alPaths')" :hint="c('integrations.alPathsTip')"><Pill>{{ c('integrations.samePaths') }}</Pill></FieldRow>
        <FieldRow v-for="(p, i) in paths" :key="i" :label="i ? '' : c('integrations.alPaths')" :hint="i ? undefined : c('integrations.alPathsTip')">
          <TextField v-model="p.here" placeholder="/mnt/user" :aria-label="c('integrations.here')" width="medium" mono @change="savePaths" /><G n="IconForward" class="a-to" /><TextField v-model="p.there" placeholder="/data" :aria-label="c('integrations.there')" width="medium" mono @change="savePaths" /><IconButton :glyph="glyphComponent('IconTrash')" :tip="c('remove')" @click="removePath(i)" />
        </FieldRow>
      </div>
      <div class="a-foot"><Button :label="c('integrations.addPath')" label-key="IconAdd" @click="paths.push({ here: '', there: '' })" /></div>
    </Card>
  </template>
  <!-- Every account has keys of its own, so the card does not wait for the settings only admins may read. -->
  <McpCard />
</template>
