<script setup lang="ts">
// Connecting a place links can go through, in the picker the settings use for remotes: the providers as tiles, then
// the picked one's fields in the same window. Verbinden tests the connection the way a share would use it and keeps
// the provider only when that worked, so the test and its verdict are one step.
import { Button, FieldRow, PasswordField, PickerWindow, TextField, type PickerItem, type PickGroup, type WindowAction } from '@glimstone/vue';
import { Select } from '@glimstone/vue/Select';
import { computed, reactive, ref, watch } from 'vue';
import { admin, type ShareTarget, type ShareTargetInput } from '@/api/admin';
import { glyphComponent } from '@/core/glyphs';
import { toast } from '@/core/toast';
import { productName } from '@/features/config/remotes';
import RemoteWin from '@/features/config/wins/RemoteWin.vue';
import { reloadRemotes, remotes } from '@/features/remotes/store';
import { t } from '@/i18n';
import { eyeWords, keepLetters, PLAIN_PICKER, shake } from '@/ui/kit';
import { brandOf, type Connectable, CONNECTABLE, kindName, OWN, remotesFor, tileMark, whyNot } from './targets';
import PickedHead from '@/ui/PickedHead.vue';

const props = defineProps<{ ownGone?: boolean }>();
const emit = defineEmits<{ added: [target: ShareTarget]; close: [] }>();

const nameOf = (c: Connectable) => (c.kind !== 'rclone' ? kindName(c.kind) : c.id === 'rclone' ? t('share.connect.other') : productName(c.id));
const groups = computed<PickGroup[]>(() => [{ id: 'self', title: t('share.connect.self') }, { id: 'cloud', title: t('share.connect.cloud') }]);
// The own link is offered while it is gone, and comes back without any fields.
const items = computed<PickerItem[]>(() => [
  ...(props.ownGone ? [{ id: OWN.id, label: t('share.targets.own'), group: 'self', mark: tileMark(brandOf('own')) }] : []),
  ...CONNECTABLE.map((c) => ({
    id: c.id, label: nameOf(c), group: c.group, mark: tileMark(brandOf(c.kind, c.id === 'rclone' ? '' : c.id)),
    sub: c.group === 'cloud' ? t('share.connect.viaRclone') : undefined, hint: c.id === 'rclone' ? t('share.connect.otherTip') : undefined, last: c.id === 'rclone',
  })),
]);
const text = computed(() => ({
  search: t('share.connect.search'), none: t('share.connect.none'), clear: t('share.connect.clear'), close: t('core.close'), cancel: t('core.cancel'), back: t('config.back'),
}));

const picked = ref<Connectable | null>(null);
const name = computed(() => (picked.value ? nameOf(picked.value) : ''));
const pickedMark = computed(() => items.value.find((i) => i.id === picked.value?.id)?.mark);
const form = reactive({ address: '', user: '', token: '', remote: '' });
const offered = computed(() => (picked.value ? remotesFor(picked.value.id, remotes.list) : []));
const SECRETS: Record<string, string> = { nextcloud: 'appPassword', gokapi: 'apiKey' };
const secret = computed(() => t(`share.connect.${SECRETS[picked.value?.kind ?? ''] ?? 'token'}`));

function pick(id: string) {
  if (id === OWN.id) {
    void add({ kind: 'own' }, t('share.targets.own'));
    return;
  }
  picked.value = CONNECTABLE.find((c) => c.id === id) ?? null;
  Object.assign(form, { address: '', user: '', token: '', remote: offered.value[0]?.name ?? '' });
}

const busy = ref(false);
const verdict = ref('');
watch(form, () => { verdict.value = ''; });
const at = (field: string) => document.querySelector(`[data-cf="${field}"]`);

function missing() {
  const c = picked.value!;
  const need = c.kind === 'rclone' ? ['remote'] : ['address', ...(c.kind === 'nextcloud' ? ['user'] : []), 'token'];
  return need.find((k) => !form[k as keyof typeof form].trim());
}

async function connect() {
  const c = picked.value!;
  const gap = missing();
  if (gap) {
    toast(t('share.connect.missing', { field: gap === 'token' ? secret.value : t(`share.connect.${gap}`) }), 'warn');
    shake(at(gap));
    return;
  }
  const input: ShareTargetInput = c.kind === 'rclone'
    ? { kind: 'rclone', remote: form.remote }
    : { kind: c.kind, address: form.address.trim(), ...(c.kind === 'nextcloud' ? { user: form.user.trim() } : {}), token: form.token };
  await add(input, name.value);
}

async function add(input: ShareTargetInput, what: string) {
  busy.value = true;
  try {
    const got = await admin.addShareTarget(input);
    toast(t('share.connect.connected', { name: what }));
    emit('added', got);
    emit('close');
  } catch (e) {
    verdict.value = whyNot(e);
  } finally {
    busy.value = false;
  }
}

const actions = computed<WindowAction[]>(() => (picked.value ? [{
  label: t('share.connect.connect'), labelKey: null, glyph: glyphComponent('IconLink'), primary: true, busy: busy.value, disabled: busy.value,
  tone: verdict.value ? 'danger' : undefined, onClick: () => { void connect(); return false; },
}] : []));

// A remote set up from here is the one to share through.
const settingUp = ref(false);
let known = new Set<string>();
function setUp() {
  known = new Set(remotes.list.map((r) => r.name));
  settingUp.value = true;
}
async function remoteSaved() {
  await reloadRemotes();
  const fresh = remotes.list.find((r) => !known.has(r.name));
  if (fresh) form.remote = fresh.name;
}
</script>

<template>
  <PickerWindow :class="PLAIN_PICKER" :title="t('share.targets.add')" :items="items" :groups="groups" :text="text" :actions="actions" :start="verdict || undefined"
    :selected="picked?.id" @keydown.capture="keepLetters" @pick="pick" @back="picked = null" @close="emit('close')">
    <template v-if="picked" #default>
      <PickedHead :name="name" :mark="pickedMark!" />
      <template v-if="picked.kind === 'rclone'">
        <FieldRow :label="t('share.connect.remote')" :hint="t('share.connect.remoteTip')">
          <Select v-if="offered.length" v-model="form.remote" :options="offered.map((r) => ({ value: r.name, label: r.name }))" :placeholder="t('share.connect.pickRemote')" :trigger-attrs="{ 'data-cf': 'remote' }" />
          <span v-else class="cs-none">{{ t('share.connect.noRemote', { name }) }}</span>
          <Button :label="t('share.connect.newRemote')" label-key="IconAdd" data-cf="new-remote" @click="setUp" />
        </FieldRow>
      </template>
      <template v-else>
        <FieldRow :label="t('share.connect.address')" :hint="t('share.connect.addressTip', { name })">
          <TextField v-model="form.address" data-cf="address" placeholder="https://" spellcheck="false" autocomplete="off" width="wide" mono />
        </FieldRow>
        <FieldRow v-if="picked.kind === 'nextcloud'" :label="t('share.connect.user')">
          <TextField v-model="form.user" data-cf="user" spellcheck="false" autocomplete="off" width="medium" />
        </FieldRow>
        <FieldRow :label="secret" :hint="picked.kind === 'nextcloud' ? t('share.connect.appPasswordTip') : t('share.connect.tokenTip', { name })">
          <PasswordField v-model="form.token" data-cf="token" autocomplete="off" width="wide" :text="eyeWords()" />
        </FieldRow>
      </template>
      <p class="cs-note">{{ t('share.connect.stays', { name }) }}</p>
    </template>
  </PickerWindow>
  <RemoteWin v-if="settingUp" :remote="null" :all="remotes.list" :start="picked?.id" @saved="remoteSaved" @close="settingUp = false" />
</template>
