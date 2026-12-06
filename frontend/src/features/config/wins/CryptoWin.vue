<script setup lang="ts">
import { FieldRow, Selector, SubCard } from '@glimstone/vue';
import { computed, onMounted, ref, watch } from 'vue';
import { closeBtn, type WinEntry } from '@/core/windows';
import { c, stepFoot } from '@/features/config/shared';
import { copyText, segItems } from '@/ui/kit';
import QrCode from '@/ui/QrCode.vue';
import { COINS } from '../donate';

const props = defineProps<{ win: WinEntry }>();
const coin = ref('btc');
const networks = computed(() => COINS.find((x) => x.id === coin.value)!.networks);
const net = ref(networks.value[0].id);
watch(coin, () => { net.value = networks.value[0].id; });
const addr = computed(() => (networks.value.find((n) => n.id === net.value) ?? networks.value[0]).address);

onMounted(() => stepFoot(props.win, [closeBtn(), { label: c('info.copyAddress'), g: 'IconCopy', primary: true, run: () => { copyText(addr.value); return false; } }]));
</script>

<template>
  <SubCard>
    <FieldRow :label="c('info.coin')"><Selector id="cr-coin" v-model="coin" :items="segItems(COINS.map((x) => [x.id, x.name]))" size="sm" activation="manual" inline button-height /></FieldRow>
    <FieldRow v-if="networks.length > 1" :label="c('info.network')"><Selector id="cr-net" v-model="net" :items="segItems(networks.map((n) => [n.id, n.name]))" size="sm" activation="manual" inline button-height /></FieldRow>
    <div class="cr-give">
      <QrCode id="cr-qr" class="cr-qr" :value="addr" />
      <div id="cr-addr" class="a-addr mono">{{ addr }}</div>
    </div>
    <!-- XRP is the one coin here whose address would otherwise make a donor look for a tag. -->
    <p id="cr-note" class="a-text muted">{{ coin === 'xrp' ? c('info.xrpNote') : '' }}</p>
  </SubCard>
</template>
