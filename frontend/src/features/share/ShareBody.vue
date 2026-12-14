<script setup lang="ts">
// Freigeben for one file or folder: where the link goes through, as tiles once there is more than this server, and
// the options of a new link that place knows. Here the window also lists the links the entry already has.
import { FieldRow, IconButton, PasswordField, Pill, Selector, SubCard, Toggle } from '@glimstone/vue';
import { computed, watch } from 'vue';
import type { ShareTarget } from '@/api/admin';
import { type Share, shareUrl } from '@/api/tools';
import { fmtDate, fmtSize } from '@/core/format';
import { glyphComponent } from '@/core/glyphs';
import { remotes } from '@/features/remotes/store';
import type { Entry } from '@/files/entries';
import { t } from '@/i18n';
import CopyBtn from '@/ui/CopyBtn.vue';
import HouseBody from '@/ui/house/HouseBody.vue';
import { end } from '@/ui/house/scenes';
import { eyeWords, plural, segItems } from '@/ui/kit';
import { limitChoices, type LinkForm } from './link';
import LinkOptions from './LinkOptions.vue';
import { brandArt, expiryChoices, howItGoes, lacks, OWN, shownTarget } from './targets';
import TargetTiles from './TargetTiles.vue';

export interface ShareState { existing: Share[]; targets: ShareTarget[]; picked: string }

const props = defineProps<{ k: Entry; f: LinkForm; st: ShareState; reroll: (s: Share) => void; close?: () => void }>();

const tiles = computed(() => props.st.targets.map((x) => ({ id: x.id, ...shownTarget(x, remotes.list) })));
const target = computed(() => props.st.targets.find((x) => x.id === props.st.picked) ?? OWN);
const here = computed(() => shownTarget(target.value, remotes.list));
const own = computed(() => target.value.kind === 'own');
const caps = computed(() => target.value.caps);

const from = end(props.k.dir ? 'folder' : 'sheet');
const route = computed(() => ({ from, to: brandArt(here.value.brand), fromLabel: props.k.name, toLabel: here.value.title }));
const sub = computed(() => (props.k.dir && !props.k.size ? undefined : fmtSize(props.k.size) || '0 B'));

// A place with steps of its own keeps the expiry when it knows it, and otherwise takes a week, as a new link does.
const expiry = computed(() => expiryChoices(caps.value.expirySteps));
watch(expiry, (choices) => {
  if (choices.some(([id]) => id === props.f.exp)) return;
  props.f.exp = choices.find(([id]) => id === String(7 * 86400))?.[0] ?? choices[0]![0];
});
const lacking = computed(() => lacks(caps.value, here.value.title));
</script>

<template>
  <HouseBody :head="t('share.shareName', { name: k.name })" :sub="sub" :route="route" :close="close">
    <TargetTiles v-if="tiles.length > 1" :items="tiles" :picked="st.picked" :label="t('share.targets.title')" @pick="st.picked = $event" />
    <p class="house-hint cs-how">{{ howItGoes(target.kind, here.sub) }}</p>
    <template v-if="own">
      <LinkOptions :f="f" :name="k.name" />
      <SubCard :title="t('share.existing')" v-if="st.existing.length" id="cs-existing">
        <FieldRow v-for="s in st.existing" :key="s.id" :label="shareUrl(s.slug)"><template #label><span class="mono cs-slug">{{ shareUrl(s.slug) }}</span></template>
          <Pill class="glim-num">{{ s.expires ? t('share.until', { date: fmtDate(Date.parse(s.expires)) }) : t('share.unlimited') }}</Pill><Pill class="glim-num">{{ plural(s.views, 'share.views') }}</Pill><IconButton :tip="t('share.reroll')" :glyph="glyphComponent('IconRetry')" :data-reroll="s.slug" @click="reroll(s)" /><CopyBtn :text="shareUrl(s.slug)" :tip="t('share.copyLink')" :done="t('share.linkCopied')" />
        </FieldRow>
      </SubCard>
    </template>
    <div v-else class="house-opts">
      <FieldRow v-if="caps.expiry" :label="t('share.valid')" data-opt="exp"><Selector v-model="f.exp" :items="segItems(expiry)" size="sm" activation="manual" inline button-height /></FieldRow>
      <FieldRow v-if="caps.limit" :label="t('share.limit')" :hint="t('share.limitTip')" data-opt="limit"><Selector v-model="f.limit" :items="segItems(limitChoices())" size="sm" activation="manual" inline button-height /></FieldRow>
      <FieldRow v-if="caps.password" :label="t('share.withPassword')" data-opt="pw"><Toggle v-model="f.pw" /></FieldRow>
      <FieldRow v-if="caps.password && f.pw" :label="t('share.password')"><PasswordField v-model="f.pass" :placeholder="t('share.passwordPlaceholder')" autocomplete="new-password" width="wide" :text="eyeWords()" /></FieldRow>
      <p v-if="lacking" class="house-hint cs-lacks">{{ lacking }}</p>
    </div>
  </HouseBody>
</template>
