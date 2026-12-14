<script setup lang="ts">
import { pathField } from '@/ui/picker';
import { Button, FieldRow, FieldRowGroup, PasswordField, PathField, Pill, Selector, SubCard, TextField, Toggle } from '@glimstone/vue';
import { nextTick, onMounted, reactive, ref } from 'vue';
import { admin, exists, type Group, type Role, type User } from '@/api/admin';
import { toast } from '@/core/toast';
import { cancelBtn, win, type WinEntry } from '@/core/windows';
import { withPassword } from '@/signin/kit';
import { shortNote, shortSaved } from '@/signin/words';
import { useUser } from '@/stores/user';
import { t } from '@/i18n';
import { attempt, c, cn, fail, stepFoot } from '@/features/config/shared';
import { eyeWords, segItems } from '@/ui/kit';
import { ROLES, roleName } from '../roles';
import AccessWin from './AccessWin.vue';
import HouseBody from '@/ui/house/HouseBody.vue';
import { scene } from '@/ui/house/scenes';

const props = defineProps<{ win: WinEntry; user: User | null; users: User[]; groups: Group[]; saved: () => void; close?: () => void }>();
const art = scene('user');
const u = props.user, isNew = !u;
const self = !!u && u.name === useUser().me.name;
const d = reactive({ name: u?.name ?? '', full: u?.full ?? '', role: (u?.role ?? 'user') as Role, scope: u?.scope ?? '/mnt/user' });
const inGroup = reactive(Object.fromEntries(props.groups.map((g) => [g.name, !!u?.groups.includes(g.name)])));
const pwOpen = ref(isNew), pw1 = ref(''), pw2 = ref(''), revoke = ref(false), blocked = ref(!!u?.blocked);
// How many sessions, tokens and passkeys the person has, null until the server answered.
const ways = ref<number | null>(null);
const at = (sel: string) => props.win.el?.querySelector(sel) ?? null;
const admins = () => props.users.filter((x) => x.role === 'admin');

async function openPassword() {
  pwOpen.value = true;
  await nextTick();
  (at('#a-upw') as HTMLInputElement | null)?.focus();
}

async function save() {
  const name = d.name.trim(), scope = d.scope.trim();
  if (!/^[a-z][a-z0-9._-]{1,31}$/.test(name)) return fail(name ? c('users.nameRule') : c('users.needName'), at('#a-uname'));
  if (props.users.some((x) => x !== u && x.name === name)) return fail(c('users.nameTaken'), at('#a-uname'));
  if (!(await exists(scope))) return fail(c('noFolder'), at('#a-uscope'));
  if (self && d.role !== 'admin') return fail(c('users.ownAdmin'), at('#a-urole'));
  if (u?.owner && d.role !== 'admin') return fail(t('signin.errors.accountOwner'), at('#a-urole'));
  if (u && u.role === 'admin' && d.role !== 'admin' && admins().length === 1) return fail(c('users.needAdmin'), at('#a-urole'));
  if (pwOpen.value) {
    if (pw1.value !== pw2.value) return fail(c('users.pwDiffer'), at('#a-upw2'));
  }
  const groups = props.groups.filter((g) => inGroup[g.name]).map((g) => g.name);
  const body = { name, full: d.full.trim() || name, role: d.role, scope, groups };
  const change = {
    ...(pwOpen.value ? { password: pw1.value, ...(revoke.value ? { revoke: true } : {}) } : {}),
    ...(u && blocked.value !== u.blocked ? { blocked: blocked.value } : {}),
  };
  const done = await attempt(withPassword(() => (u ? admin.updateUser(u.name, { ...body, ...change }) : admin.createUser({ ...body, password: pw1.value }))), at('#a-uname'));
  if (!done) return;
  props.win.close();
  toast((isNew ? c('users.created', { name: body.full }) : pwOpen.value ? c(revoke.value ? 'access.savedPwEnded' : 'users.savedPw') : c('saved')) + shortSaved(done.value));
  props.saved();
}

async function countWays() {
  if (!u || self) return;
  const lists = await Promise.all([admin.userSessions(u.name), admin.userTokens(u.name), admin.userPasskeys(u.name)]).catch(() => null);
  ways.value = lists ? lists.reduce((n, l) => n + l.length, 0) : null;
}
const showAccess = () => u && win({ title: c('access.title', { who: u.full || u.name }), house: 'tool', wide: true, body: AccessWin, props: { user: u, changed: () => { countWays(); props.saved(); } } });

onMounted(() => {
  stepFoot(props.win, [cancelBtn(), { label: isNew ? c('users.create') : c('save'), g: isNew ? 'IconAdd' : 'IconSave', primary: true, run: () => { save(); return false; } }]);
  countWays();
});
</script>

<template>
  <HouseBody :head="u ? u.full || u.name : c('users.add')" :sub="c('users.sub')" :art="art" layout="form" :close="close">
    <SubCard>
      <FieldRow :label="c('users.loginName')" :hint="c('users.loginNameTip')"><TextField id="a-uname" v-model="d.name" :readonly="self" :placeholder="c('users.loginNamePh')" width="medium" /></FieldRow>
      <FieldRow :label="c('users.displayName')"><TextField id="a-ufull" v-model="d.full" :placeholder="c('users.displayNamePh')" width="medium" /></FieldRow>
    </SubCard>
    <SubCard>
      <FieldRowGroup>
        <FieldRow :label="c('users.role')" :hint="c('users.roleTip')"><Selector id="a-urole" v-model="d.role" :items="segItems(ROLES.map((r) => [r, roleName(r)]))" size="sm" activation="manual" inline button-height /></FieldRow>
        <FieldRow :label="c('users.scope')" :hint="c('users.scopeTip')"><PathField v-model="d.scope" v-bind="pathField('a-uscope')" /></FieldRow>
      </FieldRowGroup>
    </SubCard>
    <SubCard :title="c('users.groups')">
      <FieldRow v-for="g in groups" :key="g.name" :label="g.name" :hint="g.note"><Toggle v-model="inGroup[g.name]!" :data-ug="g.name" /></FieldRow>
      <div v-if="!groups.length" class="muted">{{ c('users.noGroups') }}</div>
    </SubCard>
    <SubCard v-if="!self">
      <template v-if="pwOpen">
        <FieldRow :label="c('users.password')"><PasswordField id="a-upw" v-model="pw1" width="medium" autocomplete="new-password" :text="eyeWords()" :note="shortNote(pw1)" /></FieldRow>
        <FieldRow :label="c('users.repeat')"><PasswordField id="a-upw2" v-model="pw2" width="medium" autocomplete="new-password" :text="eyeWords()" /></FieldRow>
        <FieldRow v-if="!isNew" :label="c('access.revoke')" :hint="c('access.revokeTip')"><Toggle id="a-urevoke" v-model="revoke" /></FieldRow>
      </template>
      <FieldRow v-else :label="c('users.password')" :hint="self ? c('users.ownPwTip') : c('users.newPwTip')">
        <Pill>{{ c('users.pwSet') }}</Pill><Button :label="c('users.pwNew')" label-key="IconKey" @click="openPassword" />
      </FieldRow>
      <FieldRow v-if="!isNew && !u?.owner" :label="c('users.blocked')" :hint="c('users.blockedTip')"><Toggle id="a-ublocked" v-model="blocked" /></FieldRow>
      <FieldRow v-if="!isNew" :label="c('access.ways')" :hint="c('access.waysTip')">
        <Pill v-if="ways !== null">{{ ways === 0 ? c('access.none') : cn(ways, 'access.active') }}</Pill>
        <Button data-uaccess :label="c('access.show')" label-key="IconKeyRevoke" @click="showAccess" />
      </FieldRow>
    </SubCard>
  </HouseBody>
</template>
