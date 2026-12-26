<script setup lang="ts">
// A new remote starts with the product, picked by name and logo, and goes on to its fields in the same window, so
// nobody has to know that Nextcloud is WebDAV underneath. The fields come from rclone's own description of the
// backend: what it needs first, everything else folded below. Google, Microsoft and the other clouds that sign in
// through a browser get the token from rclone authorize on a computer with one, pasted here.
import { Button, CopyField, EmptyState, FieldRow, FieldRowGroup, Notice, PathField, PickerWindow, Pill, SubCard, TextField, Window, type PickerItem, type PickerText, type PickGroup, type WindowAction } from '@glimstone/vue';
import { Select } from '@glimstone/vue/Select';
import { computed, nextTick, onMounted, reactive, ref, shallowRef, watch } from 'vue';
import { admin, type Provider, type Remote, type RemoteCatalog, type RemoteInput, type RemoteTest, type SetupQuestion } from '@/api/admin';
import { ApiError } from '@/api/client';
import { glyphComponent } from '@/core/glyphs';
import { toast } from '@/core/toast';
import { t } from '@/i18n';
import { c, fail, refusal } from '@/features/config/shared';
import { pathField } from '@/ui/picker';
import { copyWords, shake } from '@/ui/kit';
import { type AddKind, loadCatalog, nameAndKind, optionLabel, productName, providerHint, providerName, providerPicker, questionLabel, splitOptions, suggestName, testVerdict } from '../remotes';
import RemoteField from './RemoteField.vue';
import { emptyArt } from '@/ui/art/empty';

const KIND_GROUPS: Record<AddKind, string[]> = { cloud: ['cloud'], storage: ['storage'], protocol: ['protocol', 'layered', 'more'] };
const KIND_TITLES: Record<AddKind, string> = { cloud: 'remotes.addCloud', storage: 'remotes.addBucket', protocol: 'remotes.addServer' };
// start opens a new remote straight at the fields of one product, kind offers the groups of one tile on the Remotes tab.
const props = defineProps<{ remote: Remote | null; all: Remote[]; start?: string; kind?: AddKind }>();
const emit = defineEmits<{ saved: []; close: [] }>();
const r = props.remote, isNew = !r;
const taken = props.all.filter((x) => x !== r).map((x) => x.name);

const cat = shallowRef<RemoteCatalog | null>(null);
const broken = ref('');
const provider = shallowRef<Provider | null>(null);
const typeId = ref(r?.type ?? '');
const type = computed(() => cat.value?.types.find((t) => t.id === typeId.value) ?? null);

const values = reactive<Record<string, string>>({ ...(r?.params ?? {}) });
const name = ref(r?.name ?? ''), mount = ref(r?.mount ?? '/remotes/'), path = ref(r?.path ?? '');
let mountTouched = !!r, nameTouched = !!r;
const token = ref(''), signing = ref(false), pasted = ref('');
const signedIn = computed(() => !!token.value || !!r?.secrets?.includes('token'));

const more = ref(false);
const testing = ref(false);
const result = ref<RemoteTest | null>(null);
// What a test brought that outlives the next change: the question to answer and the shares to pick from.
const question = ref<SetupQuestion | null>(null);
const shares = ref<string[]>([]);
const form = ref<HTMLElement | null>(null);
const at = (sel: string) => form.value?.closest('.glim-window')?.querySelector(sel) ?? null;

watch([values, path, token], () => { result.value = null; });

const who = computed(() => (provider.value ? providerName(provider.value.id) : type.value?.description ?? typeId.value));
const split = computed(() => (type.value ? splitOptions(type.value, provider.value?.preset, values) : { first: [], rest: [] }));
const pathWord = computed(() => type.value?.pathHint ?? 'folder');

// The products in the catalog's groups, then the backends without a product, under their rclone names.
const picker = computed(() => providerPicker(cat.value?.providers ?? []));
const shown = (group?: string) => !props.kind || KIND_GROUPS[props.kind].includes(group ?? '');
const groups = computed<PickGroup[]>(() => [
  ...picker.value.groups,
  { id: 'more', title: c('remotes.pickMore', { count: cat.value?.unlisted.length ?? 0 }) },
].filter((g) => shown(g.id)));
const items = computed<PickerItem[]>(() => [
  ...picker.value.items,
  ...(cat.value?.unlisted ?? []).map((b) => ({ id: b, label: b, group: 'more', mark: glyphComponent('IconCloud') })),
].filter((i) => shown(i.group)));
const addTitle = computed(() => c(props.kind ? KIND_TITLES[props.kind] : 'remotes.add'));
const tileName = (id: string, fallback: string) => (cat.value?.providers.some((x) => x.id === id) ? nameAndKind(providerName(id)).name : fallback);
// The picker fills in the query itself.
const pickText = computed<PickerText>(() => ({
  search: c('remotes.search'),
  none: c('remotes.searchNone', { s3: tileName('s3', 'S3'), webdav: tileName('webdav', 'WebDAV') }),
  clear: c('remotes.clear'),
  close: t('core.close'),
  cancel: t('core.cancel'),
  back: c('back'),
}));

function pick(id: string) {
  const p = cat.value?.providers.find((x) => x.id === id) ?? null;
  choose(p, p?.backend ?? id);
}
function choose(p: Provider | null, backend: string) {
  provider.value = p;
  typeId.value = backend;
  for (const k of Object.keys(values)) delete values[k];
  Object.assign(values, p?.preset ?? {});
  if (!nameTouched) {
    name.value = suggestName(p ? productName(p.id) : backend, taken);
    if (!mountTouched) mount.value = '/remotes/' + name.value;
  }
  token.value = '';
  question.value = null;
  shares.value = [];
  more.value = false;
}
function back() {
  typeId.value = '';
  provider.value = null;
}

const fieldOf = (k: string) => at(`[data-rf="${k}"]`);
function missing(): [string, Element | null] | null {
  for (const o of split.value.first) {
    if (!o.required || values[o.name]?.trim() || o.default || (o.secret && r?.secrets?.includes(o.name))) continue;
    return [c('remotes.missing', { field: optionLabel(o.name) }), fieldOf(o.name)];
  }
  if (type.value?.oauth && !signedIn.value) return [c('remotes.signInFirst', { who: who.value }), at('#a-oauth')];
  return null;
}

// The form as rclone takes it. An empty field clears its parameter, except a secret, which stays as saved, and the
// host key the last test showed holds the remote to that server.
function input(): RemoteInput {
  const params: Record<string, string> = {};
  for (const [k, v] of Object.entries(values)) {
    if (v.trim() || r?.params?.[k] !== undefined) params[k] = v.trim();
  }
  if (token.value) params.token = token.value;
  const key = result.value?.hostKey;
  if (key && !params.host_keys) params.host_keys = key.pin;
  return { name: name.value.trim(), type: typeId.value, path: path.value.trim(), mount: mount.value.trim(), params };
}

async function test() {
  const m = missing();
  if (m) return fail(...m);
  testing.value = true;
  result.value = null;
  let got: RemoteTest;
  try {
    got = await admin.testRemote({ ...input(), ...(r ? { name: r.name } : {}) });
  } catch (e) {
    got = { ok: false, entries: 0, refused: e instanceof Error ? e.message : String(e) };
  }
  testing.value = false;
  if (got.question) {
    question.value = got.question;
    await nextTick();
    shake(fieldOf(got.question.name));
    return;
  }
  result.value = got;
  if (got.shares) shares.value = got.shares;
  if (!got.ok) shake(at('#a-rtest'));
}

// The verdict at the start of the foot, beside the button that carries it.
const verdict = computed(() => (result.value ? testVerdict(result.value, path.value.trim()) : ''));

async function useToken() {
  if (!pasted.value.trim()) return fail(c('remotes.needToken'), at('#a-rtoken'));
  const got = await admin.remoteToken(typeId.value, pasted.value.trim()).catch(() => null);
  if (!got?.token) return fail(c('remotes.tokenRejected'), at('#a-rtoken'));
  token.value = got.token;
  signing.value = false;
  pasted.value = '';
  toast(c('remotes.signedIn', { who: who.value }));
}

async function save() {
  const n = name.value.trim(), m = mount.value.trim();
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(n)) return fail(n ? c('lowercaseOnly') : c('remotes.needName'), at('#a-rname'));
  if (taken.includes(n)) return fail(c('nameTaken'), at('#a-rname'));
  if (!/^\/remotes\/.+/.test(m)) return fail(c('remotes.underRemotes', { name: n }), at('#a-rmount'));
  const miss = missing();
  if (miss) return fail(...miss);
  let out: Remote;
  try {
    out = r ? await admin.updateRemote(r.name, input()) : await admin.addRemote(input());
  } catch (e) {
    // rclone's setup has a choice to make first, which the test brings up.
    if (e instanceof ApiError && e.problem?.code === 'setupQuestion') return void test();
    return fail(refusal(e), at('#a-rname'));
  }
  emit('close');
  toast(out.error ? c('remotes.savedNotMounted', { name: n }) : isNew ? c('remotes.addedAt', { name: n, mount: m }) : c('saved'), out.error ? 'warn' : 'ok');
  emit('saved');
}

// The test keeps its words, so the button keeps its width, and its colour and bubble say how it went.
const actions = computed<WindowAction[]>(() => {
  if (!type.value) return [];
  const x = result.value;
  return [
    {
      label: c('test'), labelKey: null, glyph: glyphComponent(!x || x.ok ? 'IconCheck' : 'IconClose'),
      tone: x ? (x.ok ? 'ok' : 'danger') : undefined, busy: testing.value, disabled: testing.value,
      title: x ? (x.ok ? c('remotes.connected') : c('remotes.notConnected')) : undefined,
      attrs: { id: 'a-rtest' }, onClick: () => { void test(); return false; },
    },
    { label: isNew ? c('add') : c('save'), labelKey: null, glyph: glyphComponent(isNew ? 'IconAdd' : 'IconSave'), primary: true, onClick: () => { void save(); return false; } },
  ];
});

// A new remote opens on the tiles once rclone has said what it can reach. A saved one, and the wait for rclone, take a
// plain window, which has no tiles to go back to.
const host = computed(() => (isNew && cat.value ? PickerWindow : Window));
const hostProps = computed(() => {
  const start = verdict.value || undefined;
  if (host.value === PickerWindow) return { search: true, title: addTitle.value, items: items.value, groups: groups.value, text: pickText.value, actions: actions.value, start };
  return { title: isNew ? addTitle.value : c('remotes.edit'), actions: actions.value, start, text: { cancel: t('core.cancel'), close: t('core.close') }, closeOnBackdrop: !type.value };
});

function nameTyped() {
  nameTouched = true;
  if (!mountTouched) mount.value = '/remotes/' + name.value.trim().toLowerCase();
}

onMounted(() => {
  loadCatalog().then((got) => {
    cat.value = got;
    if (r) provider.value = got.providers.find((p) => p.id === r.provider) ?? null;
    else if (props.start && got.providers.some((p) => p.id === props.start)) pick(props.start);
  }, (e: unknown) => { broken.value = e instanceof Error ? e.message : String(e); });
});
</script>

<template>
  <component :is="host" v-bind="hostProps" @pick="pick" @back="back" @close="emit('close')">
    <template v-if="host === Window || typeId" #default>
      <template v-if="broken"><EmptyState nested :glyph="emptyArt('broken')" :title="c('remotes.noCatalog')" /><Notice tone="fail">{{ broken }}</Notice></template>
      <EmptyState v-else-if="!cat" nested :title="c('remotes.loading')" />
      <EmptyState v-else-if="!type" nested :glyph="emptyArt('broken')" :title="c('remotes.unknownType', { type: typeId })" />
      <div v-else ref="form">
        <SubCard :title="who" :hint="provider ? providerHint(provider.id) : undefined">
          <FieldRow v-if="type.oauth" :label="c('remotes.account')" :hint="c('remotes.accountTip')">
            <template v-if="signedIn"><Pill tone="ok">{{ c('remotes.signedInPill') }}</Pill><Button id="a-oauth" :label="c('remotes.otherAccount')" label-key="IconSignIn" @click="signing = true" /></template>
            <Button v-else id="a-oauth" :label="c('remotes.signInAt', { who })" label-key="IconSignIn" @click="signing = true" />
          </FieldRow>
          <FieldRowGroup v-if="type.oauth && signing">
            <FieldRow :label="c('remotes.onYourPc')" :hint="c('remotes.onYourPcTip')"><CopyField width="grow" :value="type.authorize ?? `rclone authorize &quot;${type.id}&quot;`" :label="c('remotes.onYourPc')" :text="copyWords()" /></FieldRow>
            <FieldRow :label="c('remotes.token')"><TextField id="a-rtoken" v-model="pasted" :placeholder="c('remotes.tokenPh')" spellcheck="false" autocomplete="off" width="wide" mono @keydown.enter="useToken" /><Button :label="c('remotes.takeToken')" label-key="IconCheck" @click="useToken" /></FieldRow>
          </FieldRowGroup>
          <RemoteField v-for="o in split.first" :key="o.name" :o="o" :values="values" :provider="provider" :type="type.id" :saved="r?.secrets?.includes(o.name) ?? false" />
          <FieldRow :label="c(`remotes.path.${pathWord}`)" :hint="c(`remotes.pathTip.${pathWord}`)">
            <template #label>{{ c(`remotes.path.${pathWord}`) }}{{ ' ' }}<small>{{ c('optional') }}</small></template>
            <Select v-if="shares.length" v-model="path" :options="shares.map((s) => ({ value: s, label: s }))" :placeholder="c('remotes.pickShare')" :trigger-attrs="{ 'data-rf': 'path' }" />
            <TextField v-else v-model="path" width="medium" data-rf="path" :placeholder="pathWord === 'folder' ? '/' : ''" spellcheck="false" mono />
          </FieldRow>
          <FieldRow v-if="question" :label="questionLabel(question.name)" :hint="c('remotes.q.hint')">
            <Select v-model="values[question.name]" :options="question.choices.map((x) => ({ value: x.value, label: x.help || x.value }))" :placeholder="c('remotes.q.pick')" :trigger-attrs="{ 'data-rf': question.name }" />
          </FieldRow>
          <FieldRow v-if="result?.hostKey" :label="c('remotes.hostKey')" :hint="c('remotes.hostKeyTip')">
            <span class="a-hostkey mono" data-hostkey>{{ result.hostKey.fingerprint }}</span>
          </FieldRow>
        </SubCard>
        <SubCard v-if="split.rest.length" :title="c('remotes.more')">
          <FieldRow :label="c('remotes.moreCount', { count: split.rest.length })" :hint="c('remotes.moreTip')">
            <Button id="a-rmore" :label="more ? c('remotes.moreHide') : c('remotes.moreShow')" :label-key="more ? 'IconCollapse' : 'IconExpand'" @click="more = !more" />
          </FieldRow>
          <template v-if="more">
            <RemoteField v-for="o in split.rest" :key="o.name" :o="o" :values="values" :provider="provider" :type="type.id" :saved="r?.secrets?.includes(o.name) ?? false" />
          </template>
        </SubCard>
        <SubCard>
          <FieldRowGroup>
            <FieldRow :label="c('remotes.name')" :hint="c('remotes.nameTip')"><TextField id="a-rname" v-model="name" :placeholder="c('remotes.namePh')" width="medium" @input="nameTyped" /></FieldRow>
            <FieldRow :label="c('remotes.mountAt')" :hint="c('remotes.mountAtTip')"><PathField v-model="mount" v-bind="pathField('a-rmount')" @input="mountTouched = true" /></FieldRow>
          </FieldRowGroup>
        </SubCard>
      </div>
    </template>
  </component>
</template>
