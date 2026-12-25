<script setup lang="ts">
// The ways into another person's account, each one to take away on its own or all of them at once. The password
// stays, that is changed in the user's own window.
import { Badge, Button, EmptyState, ListRow, SubCard } from '@glimstone/vue';
import { computed, onMounted, ref } from 'vue';
import { admin, type Passkey, type Session, type Token, type User } from '@/api/admin';
import { fmtDate } from '@/core/format';
import { G } from '@/core/glyphs';
import { toast } from '@/core/toast';
import { attempt, ago, c } from '@/features/config/shared';
import { t } from '@/i18n';
import { houseAsk } from '@/ui/house/ask';
import { scene } from '@/ui/house/scenes';
import { rowAction } from '@/ui/kit';
import { device } from '../sessions';
import { emptyArt } from '@/ui/art/empty';
import { vButtonRow } from '@/ui/buttonRow';

const props = defineProps<{ user: User; changed: () => void }>();
const who = props.user.full || props.user.name;
const sessions = ref<Session[]>([]), tokens = ref<Token[]>([]), passkeys = ref<Passkey[]>([]);
const any = computed(() => sessions.value.length + tokens.value.length + passkeys.value.length > 0);

async function load() {
  const [s, t, p] = await Promise.allSettled([admin.userSessions(props.user.name), admin.userTokens(props.user.name), admin.userPasskeys(props.user.name)]);
  if (s.status === 'fulfilled') sessions.value = s.value;
  if (t.status === 'fulfilled') tokens.value = t.value;
  if (p.status === 'fulfilled') passkeys.value = p.value;
}
onMounted(() => { load().catch(() => {}); });

async function after(done: Promise<unknown>, note: string) {
  if (!(await attempt(done))) return;
  await load();
  props.changed();
  toast(note);
}
function signOut(s: Session) {
  const name = device(s.userAgent).name;
  houseAsk({
    art: scene('signout'), head: c('access.signOutAsk', { who, device: name }), sub: c('access.signOutSub', { who }),
    verb: c('access.signOutVerb'), g: 'IconSignOut', sure: t('core.sureSignOut'),
    run: () => after(admin.endUserSession(props.user.name, s.id), c('security.signedOut', { device: name })),
  });
}
function revoke(token: Token) {
  houseAsk({
    art: scene('revoke'), head: c('security.revokeTokenAsk', { name: token.name }), sub: c('security.revokeTokenSub'),
    verb: c('security.revoke'), g: 'IconKeyRevoke', sure: t('core.sureRevoke'),
    run: () => after(admin.revokeUserToken(props.user.name, token.id), c('security.tokenRevoked', { name: token.name })),
  });
}
function removePasskey(p: Passkey) {
  houseAsk({
    art: scene('removepasskey'), head: c('access.removePasskeyAsk', { name: p.name }), sub: c('access.removePasskeySub', { who }),
    verb: c('remove'), g: 'IconTrash', sure: t('core.sureRemove'),
    run: () => after(admin.removeUserPasskey(props.user.name, p.id), c('security.passkeyRemoved', { name: p.name })),
  });
}
function endAll() {
  houseAsk({
    art: scene('endall'), head: c('access.endAllAsk', { who }), sub: c('access.endAllSub'),
    verb: c('access.end'), g: 'IconKeyRevoke', sure: t('core.sureEnd'),
    run: () => after(admin.updateUser(props.user.name, { revoke: true }), c('access.allEnded', { who })),
  });
}
const tokenTip = (t: Token) => c('security.tokenCreated', { date: fmtDate(t.created) }) + (t.expires ? c('security.tokenExpires', { date: fmtDate(t.expires) }) : c('security.tokenNoExpiry'));
</script>

<template>
  <SubCard :title="c('security.sessions')">
    <div v-if="sessions.length" class="a-rows">
      <ListRow v-for="s in sessions" :key="s.id" steady :name="device(s.userAgent).name" :meta="[s.ip, ago(s.seen)].join(' · ')" :tip="c('access.since', { date: fmtDate(s.created) })"
        :action="rowAction([c('access.signOutVerb'), 'IconSignOut', () => signOut(s)])">
        <template #tile><G :n="device(s.userAgent).g" /></template>
      </ListRow>
    </div>
    <EmptyState v-else nested :glyph="emptyArt('browser')" :title="c('access.noSessions')" />
  </SubCard>
  <SubCard :title="c('security.tokens')">
    <div v-if="tokens.length" class="a-rows">
      <ListRow v-for="t in tokens" :key="t.id" steady :name="t.name" :meta="t.last ? c('security.used', { ago: ago(t.last) }) : c('security.neverUsed')" :tip="tokenTip(t)"
        :action="rowAction([c('security.revoke'), 'IconKeyRevoke', () => revoke(t)])">
        <template #tile><G n="IconKey" /></template>
        <template #badges><Badge size="small">{{ t.rights === 'rw' ? c('security.readWrite') : c('security.read') }}</Badge></template>
      </ListRow>
    </div>
    <EmptyState v-else nested :glyph="emptyArt('key')" :title="c('access.noTokens')" />
  </SubCard>
  <SubCard :title="c('security.passkeys')">
    <div v-if="passkeys.length" class="a-rows">
      <ListRow v-for="p in passkeys" :key="p.id" steady :name="p.name" :meta="[p.origin, p.last ? c('security.used', { ago: ago(p.last) }) : c('security.neverUsed')].join(' · ')" :tip="c('security.passkeyTip', { origin: p.origin })"
        :action="rowAction([c('remove'), 'IconTrash', () => removePasskey(p)])">
        <template #tile><G n="IconKey" /></template>
      </ListRow>
    </div>
    <EmptyState v-else nested :glyph="emptyArt('key')" :title="c('access.noPasskeys')" />
  </SubCard>
  <div v-button-row v-if="any" class="a-foot"><Button data-acc-all :label="c('access.endAll')" label-key="IconKeyRevoke" @click="endAll" /></div>
</template>
