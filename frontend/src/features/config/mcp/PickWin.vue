<script setup lang="ts">
// The clients to pick from: the ones on this computer, the cloud ones where the server can be reached from outside,
// and the other client last.
import { InfoBubble, ReadmeButton } from '@glimstone/vue';
import { computed, onMounted } from 'vue';
import { closeBtn, type WinEntry } from '@/core/windows';
import { c, stepFoot } from '@/features/config/shared';
import ClientMark from './ClientMark.vue';
import { CLOUD_CLIENTS, LOCAL_CLIENTS, type McpClient, OTHER_CLIENT } from './clients';

const props = defineProps<{ win: WinEntry; cloud: boolean; pick: (client: McpClient) => void }>();
const nameOf = (x: McpClient) => (x === OTHER_CLIENT ? c('mcp.other') : x.name);
const groups = computed(() => [
  { id: 'local', title: c('mcp.local'), tip: '', clients: LOCAL_CLIENTS },
  { id: 'cloud', title: c('mcp.cloud'), tip: c('mcp.cloudTip'), clients: props.cloud ? CLOUD_CLIENTS : [] },
].filter((g) => g.clients.length));

function choose(x: McpClient) {
  props.win.close();
  props.pick(x);
}
const parts = (x: McpClient): [{ name: string; sub?: string; onClick: () => void }] => [{ name: nameOf(x), sub: x.kind ? c(`mcp.kind.${x.kind}`) : undefined, onClick: () => choose(x) }];

onMounted(() => stepFoot(props.win, [closeBtn()]));
</script>

<template>
  <template v-for="g in groups" :key="g.id">
    <h3 class="mcp-group">{{ g.title }}<InfoBubble v-if="g.tip" :tip="g.tip" /></h3>
    <div class="mcp-pick" :data-group="g.id">
      <ReadmeButton v-for="x in g.clients" :key="x.id" brand="house" :class="[x.tile, { 'mcp-lift': x.lift }]" :parts="parts(x)" :data-client="x.id">
        <template #mark><ClientMark :client="x" /></template>
      </ReadmeButton>
    </div>
  </template>
  <div class="mcp-pick mcp-alone">
    <ReadmeButton brand="house" :parts="parts(OTHER_CLIENT)" data-client="other"><template #mark><ClientMark :client="OTHER_CLIENT" /></template></ReadmeButton>
  </div>
</template>
