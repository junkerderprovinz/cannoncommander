<script setup lang="ts">
// GlimStone's About card and its three giving windows. A window is mounted only while it is open, so nothing from a
// payment service loads before somebody asks for it.
import { COFFEE_BUTTON_SVG, parseAmount, type CryptoCoin, type CryptoNetwork, type GiveFrequency } from '@glimstone/core';
import { BrandMark, CoffeeDialog, CryptoDonateDialog, InfoAboutCard, PaypalDialog, Selector, usePaypalButtons } from '@glimstone/vue';
import { computed, h, nextTick, onUnmounted, ref, watch } from 'vue';
import { glyphComponent } from '@/core/glyphs';
import { host } from '@/core/host';
import { c } from '@/features/config/shared';
import { t } from '@/i18n';
import { copyText } from '@/ui/kit';
import QrCode from '@/ui/QrCode.vue';
import { COFFEE_WIDGET, coins, PAYPAL, PAYPAL_AMOUNTS, PAYPAL_PAGE } from './donate';

type Open = 'coffee' | 'paypal' | 'crypto' | null;
const open = ref<Open>(null);
const dialog = ref<{ card: HTMLDivElement | null } | null>(null);
const close = () => { open.value = null; };
const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
watch(open, async (now) => {
  document.removeEventListener('keydown', onKey);
  if (!now) return;
  document.addEventListener('keydown', onKey);
  await nextTick();
  dialog.value?.card?.focus();
});
onUnmounted(() => document.removeEventListener('keydown', onKey));

const coffeeArt = () => h(BrandMark, { svg: COFFEE_BUTTON_SVG });
const appeal = () => c('info.appeal');

// The desktop window opens no popups on macOS and Linux, and PayPal's login lives in one.
const paypalOutside = computed(() => host.desktop && host.os !== 'windows');
function paypal() {
  if (paypalOutside.value) window.open(PAYPAL_PAGE, '_blank', 'noopener');
  else open.value = 'paypal';
}
const frequency = ref<GiveFrequency>('once');
const preset = ref<string | null>('25');
const typed = ref('');
const typedValid = computed(() => parseAmount(typed.value) !== null);
const status = ref<'idle' | 'done' | 'failed'>('idle');
watch(typed, () => { if (typedValid.value) preset.value = null; });
function pickPreset(amount: string) {
  preset.value = amount;
  typed.value = '';
}
const amount = () => (typedValid.value ? parseAmount(typed.value) : preset.value);
const buttonsRef = usePaypalButtons(() => ({
  config: PAYPAL,
  frequency: frequency.value,
  amount: amount(),
  description: 'CannonCommander',
  onDone: () => { status.value = 'done'; },
  onError: () => { status.value = 'failed'; },
}));

const offered = computed(() => coins());
const coin = ref<CryptoCoin>(offered.value[0]!);
const network = ref<CryptoNetwork>(coin.value.networks[0]!);
function pick(next: CryptoCoin, on: CryptoNetwork) {
  coin.value = next;
  network.value = on;
}
</script>

<template>
  <InfoAboutCard
    :text="{ title: c('info.about'), body: c('info.about1'), coffee: c('info.about2'), coffeeButton: c('info.coffeeButton'), paypalButton: 'PayPal', cryptoButton: c('info.crypto') }"
    :coffee-art="coffeeArt"
    :paypal-glyph="glyphComponent('IconPayPal')"
    :crypto-glyph="glyphComponent('IconBitcoin')"
    :on-coffee="() => (open = 'coffee')"
    :on-paypal="paypal"
    :on-crypto="() => (open = 'crypto')"
  />
  <Teleport v-if="open" to="body">
    <CoffeeDialog
      v-if="open === 'coffee'"
      ref="dialog"
      :widget-url="COFFEE_WIDGET"
      :text="{ title: 'Buy Me a Coffee', appeal: appeal(), intro: c('info.coffeeIntro'), closeLabel: t('core.close') }"
      @close="close"
    />
    <PaypalDialog
      v-else-if="open === 'paypal'"
      ref="dialog"
      v-model:frequency="frequency"
      v-model:typed="typed"
      :text="{
        title: 'PayPal', appeal: appeal(), intro: c('info.paypalIntro'), frequencyLabel: c('info.often'),
        frequencies: { once: c('info.once'), month: c('info.monthly'), year: c('info.yearly') },
        amountLabel: c('info.amount'), otherAmount: c('info.otherAmount'), loading: c('info.paypalLoading'),
        thanks: c('info.paypalThanks'), failed: c('info.paypalFailed'), closeLabel: t('core.close'),
      }"
      :amounts="PAYPAL_AMOUNTS"
      currency-symbol="€"
      :preset="preset"
      :typed-valid="typedValid"
      :buttons-ref="buttonsRef"
      :status="status"
      @update:preset="pickPreset"
      @close="close"
    >
      <template #selector="{ labelledBy, options, value, onChange }">
        <Selector :aria-labelledby="labelledBy" :model-value="value" :items="options.map((o) => ({ id: o.value, label: o.label }))" activation="manual" inline button-height @update:model-value="onChange" />
      </template>
    </PaypalDialog>
    <CryptoDonateDialog
      v-else-if="open === 'crypto'"
      ref="dialog"
      :coins="offered"
      :coin="coin"
      :network="network"
      :text="{ title: c('info.cryptoTitle'), appeal: c('info.cryptoAppeal'), intro: c('info.cryptoIntro'), networks: c('info.networks'), copyLabel: c('info.copyAddress'), closeLabel: t('core.close') }"
      @pick="pick"
      @copy="(_, on) => copyText(on.address)"
      @close="close"
    >
      <template #qr="{ value }"><QrCode class="glim-give-qr" :value="value" /></template>
    </CryptoDonateDialog>
  </Teleport>
</template>
