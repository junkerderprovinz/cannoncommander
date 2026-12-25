<script setup lang="ts">
// Where an MCP key comes from, and the only place it is ever shown: the server keeps a fingerprint, so a key nobody
// copied has to be replaced. Every account manages its own keys here. Admins also see everybody else's, may take
// writing away or revoke them, and switch the sign-in through OAuth.
import { componentText } from '@glimstone/core';
import { Button, Card, CopyField, EmptyState, FieldRow, ListRow, Notice, Pill, SubCard, Toggle, useDismissed } from '@glimstone/vue';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { mcp, type McpKey, type McpKeys, type McpOAuth } from '@/api/mcp';
import { on } from '@/api/sse';
import { fmtDate } from '@/core/format';
import { language } from '@/i18n';
import { toast } from '@/core/toast';
import { win } from '@/core/windows';
import { ago, attempt, c, cn } from '@/features/config/shared';
import { t } from '@/i18n';
import { useUser } from '@/stores/user';
import { houseAsk } from '@/ui/house/ask';
import { scene } from '@/ui/house/scenes';
import { copyWords, rowAction, rowMenu } from '@/ui/kit';
import ClientMark from './ClientMark.vue';
import ClientWin from './ClientWin.vue';
import { clientById, type McpClient } from './clients';
import LogWin from './LogWin.vue';
import OAuthRows from './OAuthRows.vue';
import PickWin from './PickWin.vue';
import ProofWin from './ProofWin.vue';
import { renameKey } from './rename';
import { mcpUrl } from './snippets';
import { emptyArt } from '@/ui/art/empty';
import { vButtonRow } from '@/ui/buttonRow';

const user = useUser();
const data = ref<McpKeys | null>(null), every = ref<McpKeys | null>(null);
const showRevoked = ref(false);
const portKnown = useDismissed('mcp-desktop-port');
const admin = computed(() => user.admin());

async function load() {
  const [mine, all] = await Promise.allSettled([mcp.keys(), admin.value ? mcp.keys(true) : Promise.reject(new Error('not an admin'))]);
  if (mine.status === 'fulfilled') data.value = mine.value;
  if (all.status === 'fulfilled') every.value = all.value;
}

const keys = computed(() => data.value?.keys ?? []);
const revoked = computed(() => data.value?.revoked ?? []);
const others = computed(() => every.value?.keys.filter((k) => !k.own) ?? []);
const working = computed(() => keys.value.filter((k) => !k.unusable).length);
// An account with nothing connected sees only the way to connect, as every other empty card does.
const empty = computed(() => !!data.value && !keys.value.length && !revoked.value.length && !data.value.oauth.active);
const status = computed(() => {
  if (working.value) return cn(working.value, 'mcp.statusOn');
  if (data.value?.oauth.active) return c('mcp.statusOAuth');
  return keys.value.length ? c('mcp.statusNone') : c('mcp.statusOff');
});
const base = () => new URL(import.meta.env.BASE_URL, location.href).pathname;
const endpointParts = computed(() => ({ origin: location.origin + base(), endpointPath: data.value?.endpointPath ?? 'mcp' }));
const endpoint = computed(() => mcpUrl(endpointParts.value));
const connector = computed(() => (data.value?.oauth.issuer ? mcpUrl({ origin: data.value.oauth.issuer + base(), endpointPath: data.value.endpointPath }) : ''));

function facts(k: McpKey) {
  const client = clientById(k.client);
  const made = k.rotatedAt ? c('mcp.rotatedAt', { date: fmtDate(k.rotatedAt) }) : c('mcp.createdAt', { date: fmtDate(k.createdAt) });
  return [client?.name, made, k.unusable ? c('mcp.unusableTip') : ''].filter(Boolean).join(' ');
}

// Switching sign-in through OAuth off, or moving its address, ends every grant, so the keys are read again.
function oauthChanged(oauth: McpOAuth) {
  if (data.value) data.value.oauth = oauth;
  void load();
}

function connect(client: McpClient) {
  win({
    title: c('mcp.dialogTitle', { name: client.name || c('mcp.other') }), wide: true, house: 'form', body: ClientWin,
    props: {
      client, state: () => data.value, reload: load, admin: admin.value, endpoint: endpointParts.value, connector: connector.value,
      made: (got: { item: McpKey }) => { toast(c('mcp.made', { name: got.item.label })); void load(); }, oauthChanged,
    },
  });
}
const choose = () => win({ title: c('mcp.choose'), house: 'tool', wide: true, body: PickWin, props: { cloud: !data.value?.desktop, pick: connect } });

interface Proof { head: string; sub: string; art: string; verb: string; glyph: string; sure?: string; run: () => Promise<string | void>; done: () => void }
const proof = (p: Proof) => win({ title: p.head, house: 'scene', body: ProofWin, props: { ...p } });
function setWrite(k: McpKey, allow: boolean) {
  if (!allow) {
    void attempt(mcp.update(k.id, { canWrite: false })).then((ok) => { if (ok) toast(c('mcp.writeOff', { name: k.label })); return load(); });
    return;
  }
  proof({
    head: c('mcp.writeHead', { name: k.label }), sub: c('mcp.writeSub'), art: scene('mcpwrite'), verb: c('mcp.consent.allow'), glyph: 'IconUnlock',
    run: async () => { await mcp.update(k.id, { canWrite: true }); },
    done: () => { toast(c('mcp.writeOn', { name: k.label })); void load(); },
  });
}
function replace(k: McpKey) {
  proof({
    head: c('mcp.replaceAsk', { name: k.label }), sub: c('mcp.replaceSub'), art: scene('mcpreplace'), verb: c('mcp.replace'), glyph: 'IconRetry',
    sure: t('core.sureReplace'),
    run: async () => (await mcp.rotate(k.id)).key,
    done: () => { toast(c('mcp.replaced', { name: k.label })); void load(); },
  });
}
const rename = (k: McpKey) => renameKey(k, async (label) => { await mcp.update(k.id, { label }); toast(c('mcp.renamed')); await load(); });
const log = (k: McpKey) => win({ title: k.label, house: 'tool', body: LogWin, props: { k } });
const logAction = (k: McpKey) => rowAction([c('mcp.log'), 'IconLog', () => log(k)]);
// A key that came through OAuth keeps its name and cannot be replaced, only revoked.
const keyMenu = (k: McpKey) => rowMenu(
  !k.viaOAuth && [c('mcp.rename'), 'IconPencil', () => rename(k)],
  !k.viaOAuth && [c('mcp.replace'), 'IconRetry', () => replace(k)],
  [c('security.revoke'), 'IconKeyRevoke', () => revoke(k)],
);
function revoke(k: McpKey) {
  houseAsk({
    art: scene('revoke'), head: c('mcp.revokeAsk', { name: k.label }), sub: c('mcp.revokeSub'),
    verb: c('security.revoke'), g: 'IconKeyRevoke', sure: t('core.sureRevoke'),
    run: async () => { if (!(await attempt(mcp.revoke(k.id)))) return; toast(c('mcp.revoked', { name: k.label })); await load(); },
  });
}
function purge(k: McpKey) {
  houseAsk({
    art: scene('purgekey'), head: c('mcp.purgeAsk', { name: k.label }), sub: c('mcp.purgeSub'),
    verb: c('remove'), g: 'IconTrash', sure: t('core.sureRemove'),
    run: async () => { if (!(await attempt(mcp.purge(k.id)))) return; toast(c('removed', { name: k.label })); await load(); },
  });
}

let stop = () => {};
onMounted(async () => {
  stop = on('mcp.changed', () => { void load(); });
  await load().catch(() => {});
});
onBeforeUnmount(() => stop());
// The account is known a moment after the page starts, and only then does an admin's list come.
watch(admin, (yes) => { if (yes) void load(); });
</script>

<template>
  <Card :title="c('mcp.title')" :hint="c('mcp.hint')" data-mcp="card">
    <template v-if="empty">
      <EmptyState nested :glyph="emptyArt('key')" :title="c('mcp.noClient')" />
      <div v-button-row class="glim-empty-foot"><Button id="mcp-choose" :label="c('mcp.choose')" label-key="IconLink" @click="choose" /></div>
    </template>
    <template v-else>
      <FieldRow :label="c('mcp.status')"><Pill :tone="working ? 'ok' : 'neutral'" data-mcp="status">{{ status }}</Pill></FieldRow>
      <template v-if="data">
        <FieldRow :label="c('mcp.endpoint')" :hint="c('mcp.endpointTip')"><CopyField width="grow" :value="endpoint" :label="c('mcp.endpoint')" :text="copyWords()" data-mcp="endpoint" /></FieldRow>
        <Notice v-if="data.desktop && !portKnown" :text="componentText(language()).notice" data-mcp="port" @dismiss="portKnown = true">{{ c('mcp.desktopPort') }}</Notice>
        <FieldRow v-if="data.oauth.active && connector" :label="c('mcp.connector')" :hint="c('mcp.connectorTip')"><CopyField width="grow" :value="connector" :label="c('mcp.connector')" :text="copyWords()" /></FieldRow>
        <FieldRow :label="c('mcp.connect')" :hint="c('mcp.connectTip')"><Button id="mcp-choose" :label="c('mcp.choose')" label-key="IconLink" @click="choose" /></FieldRow>
      </template>
      <SubCard :title="c('mcp.keys')">
        <div v-if="keys.length" class="a-list" data-mcp="keys">
          <ListRow v-for="k in keys" :key="k.id" :name="k.label" :tip="facts(k)" :data-key="k.id" :action="logAction(k)" :menu="keyMenu(k)">
            <template #tile><span class="mcp-row-mark"><ClientMark :client="clientById(k.client)" for-key /></span></template>
            <template #badges>
              <Pill v-if="k.unusable" tone="warn">{{ c('mcp.unusable') }}</Pill>
              <Pill v-if="!k.viaOAuth" class="mono">…{{ k.hint }}</Pill>
              <Pill class="glim-num">{{ cn(k.callsToday, 'mcp.callsToday') }}</Pill>
              <Pill>{{ k.lastUsedAt ? c('security.used', { ago: ago(k.lastUsedAt) }) : c('security.neverUsed') }}</Pill>
            </template>
            <template #actions>
              <Toggle :model-value="k.canWrite" :label="c('mcp.write')" data-mcp="write" @update:model-value="setWrite(k, $event)" />
            </template>
          </ListRow>
        </div>
        <EmptyState v-else nested :glyph="emptyArt('key')" :title="c('mcp.noKeys')" />
        <template v-if="revoked.length">
          <div v-button-row class="a-foot"><Button :label="cn(revoked.length, 'mcp.revokedList')" :label-key="showRevoked ? 'IconCollapse' : 'IconExpand'" data-mcp="revoked" @click="showRevoked = !showRevoked" /></div>
          <div v-if="showRevoked" class="a-list">
            <ListRow v-for="k in revoked" :key="k.id" :name="k.label" :tip="c('mcp.revokedAt', { date: fmtDate(k.revokedAt) })" :action="logAction(k)" :menu="rowMenu([c('remove'), 'IconTrash', () => purge(k)])">
              <template #tile><span class="mcp-row-mark mcp-muted"><ClientMark :client="clientById(k.client)" for-key /></span></template>
            </ListRow>
          </div>
        </template>
      </SubCard>
    </template>
  </Card>
  <Card v-if="admin && every && data" :title="c('mcp.all')" :hint="c('mcp.allTip')" data-mcp="admin">
    <OAuthRows v-if="!data.desktop" :oauth="data.oauth" :connector="connector" :changed="oauthChanged" />
    <div v-if="others.length" class="a-list" data-mcp="others">
      <ListRow v-for="k in others" :key="k.id" :name="k.label" :tip="facts(k)" :data-key="k.id" :action="logAction(k)" :menu="rowMenu([c('security.revoke'), 'IconKeyRevoke', () => revoke(k)])">
        <template #tile><span class="mcp-row-mark"><ClientMark :client="clientById(k.client)" for-key /></span></template>
        <template #badges>
          <Pill tone="state">{{ k.owner }}</Pill>
          <Pill class="glim-num">{{ cn(k.callsToday, 'mcp.callsToday') }}</Pill>
          <Pill>{{ k.lastUsedAt ? c('security.used', { ago: ago(k.lastUsedAt) }) : c('security.neverUsed') }}</Pill>
        </template>
        <template #actions>
          <Toggle :model-value="k.canWrite" :label="c('mcp.write')" :refused="k.canWrite ? undefined : c('mcp.onlyOwner', { owner: k.owner })" data-mcp="write" @update:model-value="setWrite(k, $event)" />
        </template>
      </ListRow>
    </div>
    <EmptyState v-else nested :glyph="emptyArt('people')" :title="c('mcp.noOthers')" />
  </Card>
</template>
