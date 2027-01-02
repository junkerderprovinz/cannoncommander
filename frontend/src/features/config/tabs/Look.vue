<script setup lang="ts">
import { AccentChoice, Button, Card, ColorPicker, FieldRow, LanguagePicker, RegionPicker, Selector, SignInSceneChoice, Toggle, ToneChoice } from '@glimstone/vue';
import { applyOled, COLOR_NAMES_DE, componentText, DEFAULT_ACCENT, dismissedNoticeCount, oledRefusal, RAINBOW, restoreNotices, settingsNavReordered, storedOled, subscribeNotices, type SignInScene } from '@glimstone/core';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { lazyComponent, twice } from '@/core/lazy';
import { G } from '@/core/glyphs';
import { prefs, setPref } from '@/core/prefs';
import { toast } from '@/core/toast';
import { host } from '@/core/host';
import { language as current, languages, ownLocale, setRegion, t } from '@/i18n';
import { found, lightPressed, motionPressed, rainbowSwitched, shapePressed } from '../eggs';
import { c, P } from '@/features/config/shared';
import { SIGN_IN_MARK, storedScene, storeScene } from '@/signin/picture';
import { pickerWords, segItems } from '@/ui/kit';
import ListCard from './ListCard.vue';
import { settingsGroups } from '@/pages/settingsGroups';

const SandboxRow = import.meta.env.DESKTOP ? lazyComponent(() => import('@/features/shellmenu/SandboxRow.vue')) : null;

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x.toLowerCase() === b[i]!.toLowerCase());
const valid = (list: unknown): list is string[] => Array.isArray(list) && list.length === 8 && list.every((h) => /^#[0-9a-f]{6}$/i.test(h));
const words = computed(() => componentText(current()));
const palette = computed(() => (valid(prefs.palette) ? prefs.palette : RAINBOW));
const seed = () => (prefs.rotate ? prefs.rotateSeed || 0 : 0);

// The flags load with the page that shows them and not with the app. Without them each flag stays its emoji.
onMounted(() => twice(() => import('@glimstone/core/flags.css'))().catch(() => {}));
// Before anyone picks a language the row shows the one the browser asked for, and saves nothing.
const language = computed({ get: () => prefs.language || current(), set: (v: string) => setPref('language', v) });
const spoken = computed(() => languages().map((l) => ({ value: l.code, label: l.name, flag: l.flag })));
const region = computed({ get: () => prefs.region ?? '', set: (v: string) => { setPref('region', v); setRegion(v); } });

const shapes = computed(() => [['round', c('look.round'), 'IconCornerRound'], ['soft', c('look.soft'), 'IconCornerSoft'], ['square', c('look.square'), 'IconCornerSquare'],
  ...(prefs.shape === 'leaf' || found.leaf ? [['leaf', c('look.leaf'), 'IconCornerLeaf']] : [])] as [string, string, string][]);
const motions = computed(() => [['off', c('look.off'), 'IconMotionOff'], ['subtle', c('look.subtle'), 'IconMotionSubtle'], ['wild', c('look.wild'), 'IconMotionWild'],
  ...(prefs.motion === 'storm' || found.storm ? [['storm', c('look.storm'), 'IconMotionStorm']] : [])] as [string, string, string][]);
const lights = computed(() => [['off', c('look.lightOff'), 'IconLightOff'], ['edge', c('look.edge'), 'IconLightEdge'], ['glow', c('look.glow'), 'IconLightGlow'],
  ...(prefs.light === 'stone' || found.stone ? [['stone', c('look.stone'), 'IconLightStone']] : [])] as [string, string, string][]);
const glyphStyles = computed(() => [['filled', c('look.filled'), 'IconGlyphsFilled'], ['line', c('look.line'), 'IconGlyphsLine']] as [string, string, string][]);
const layouts = computed(() => [['cards', c('look.cards'), 'IconLayoutCards'], ['flat', c('look.flat'), 'IconLayoutFlat']] as [string, string, string][]);
const strengths = computed(() => [['neutral', words.value.tone.neutral, 'IconToneNeutral'], ['soft', words.value.tone.soft, 'IconToneSoft'], ['strong', words.value.tone.strong, 'IconToneStrong']] as [string, string, string][]);
const labelModes = computed(() => [['text', c('look.text'), 'IconLabelText'], ['textGlyph', c('look.textGlyph'), 'IconLabelTextGlyph'], ['glyph', c('look.glyph'), 'IconLabelGlyph'], ['reactive', c('look.reactive'), 'IconLabelReactive']] as [string, string, string][]);

const rainbow = computed({ get: () => prefs.rainbow, set: (on: boolean) => { rainbowSwitched(on); setPref('rainbow', on); } });
// Turning rotation on draws a fresh offset at once, so the switch does something visible.
const rotate = computed({ get: () => prefs.rotate, set: (on: boolean) => { prefs.rotateSeed = on ? 1 + Math.floor(Math.random() * 7) : 0; setPref('rotate', on); } });

// OLED belongs to the screen, so each browser keeps its own choice, and it rests while Light shows.
const oled = ref(storedOled());
const setOled = (on: boolean) => { oled.value = on; applyOled(on); };
const oledRefused = computed(() => oledRefusal(prefs.theme, { sentence: c('look.oledLight'), dark: c('look.dark'), system: c('look.system'), light: c('look.light') }));

const signInPicture = ref(storedScene());
function setSignInPicture(scene: SignInScene | undefined) {
  if (!scene) return;
  signInPicture.value = scene;
  storeScene(scene);
}

const ordered = computed(() => settingsNavReordered(settingsGroups(), prefs.tabOrder));

const hiddenNotices = ref(dismissedNoticeCount());
onBeforeUnmount(subscribeNotices(() => (hiddenNotices.value = dismissedNoticeCount())));

// The picker floats beside the palette swatch it belongs to and paints the page live while it is dragged. What it
// shows when it closes is saved, however it was closed.
const pop = ref<{ anchor: HTMLElement; hex: string; live: (hex: string) => void; done: (hex: string) => void } | null>(null);
let shown = '';
function live(hex: string) {
  shown = hex.toUpperCase();
  pop.value?.live(shown);
}
function closed() {
  if (shown) pop.value?.done(shown);
  shown = '';
  pop.value = null;
}

function slot(e: MouseEvent, i: number) {
  const el = e.currentTarget as HTMLElement;
  pop.value = {
    anchor: el, hex: palette.value[i]!,
    live: (hex) => { el.style.setProperty('--c', hex); document.documentElement.style.setProperty(`--rb-${(i - seed() + 8) % 8}`, hex); },
    done: (hex) => { const next = [...palette.value]; next[i] = hex; setPref('palette', next); },
  };
}
function resetOrder() {
  setPref('tabOrder', []);
  toast(c('look.orderReset'));
}
</script>

<template>
  <Card :title="c('look.display')">
    <FieldRow :label="c('look.language')"><LanguagePicker v-model="language" :languages="spoken" width="hug" list-id="a-langs" /></FieldRow>
    <FieldRow :label="words.region.label" :hint="words.region.hint"><RegionPicker v-model="region" :lang="ownLocale()" :text="words.region" width="hug" list-id="a-regions" /></FieldRow>
    <FieldRow :label="c('look.theme')" :hint="c('look.themeTip')"><Selector v-model="P.theme" :items="segItems([['dark', c('look.dark'), 'IconMoon'], ['light', c('look.light'), 'IconSun'], ['system', c('look.system'), 'IconThemeSystem']])" size="sm" activation="manual" button-height /></FieldRow>
    <FieldRow :label="c('look.oled')" :hint="c('look.oledTip')"><Toggle id="a-oled" :model-value="oled" :refused="oledRefused" @update:model-value="setOled" /></FieldRow>
    <FieldRow :label="words.tone.label" :hint="words.tone.hint">
      <Selector id="a-tone-strength" :label="words.tone.strength" :model-value="prefs.toneStrength" :items="segItems(strengths)" size="sm" activation="manual" button-height @press="(v) => setPref('toneStrength', v)" />
    </FieldRow>
    <FieldRow :label="c('look.corners')" :hint="c('look.cornersTip')"><Selector id="a-shape" :model-value="prefs.shape" :items="segItems(shapes)" size="sm" activation="manual" button-height @press="(v) => setPref('shape', shapePressed(v, prefs.shape))" /></FieldRow>
    <FieldRow :label="c('look.motion')" :hint="c('look.motionTip')"><Selector id="a-motion" :model-value="prefs.motion" :items="segItems(motions)" size="sm" activation="manual" button-height @press="(v) => setPref('motion', motionPressed(v, prefs.motion))" /></FieldRow>
    <FieldRow :label="c('look.lighting')" :hint="c('look.lightingTip')"><Selector id="a-light" :model-value="prefs.light" :items="segItems(lights)" size="sm" activation="manual" button-height @press="(v) => setPref('light', lightPressed(v, prefs.light))" /></FieldRow>
    <FieldRow :label="c('look.icons')" :hint="c('look.iconsTip')"><Selector id="a-glyphs" v-model="P.glyphs" :items="segItems(glyphStyles)" size="sm" activation="manual" button-height /></FieldRow>
    <FieldRow :label="c('look.layout')" :hint="c('look.layoutTip')"><Selector id="a-layout" v-model="P.layout" :items="segItems(layouts)" size="sm" activation="manual" button-height /></FieldRow>
    <!-- The desktop app signs nobody in. -->
    <FieldRow v-if="!host.desktop" :label="words.signInScene.label" :hint="c('look.signInTip')"><SignInSceneChoice :model-value="signInPicture" :mark="SIGN_IN_MARK" :text="words.signInScene" @update:model-value="setSignInPicture" /></FieldRow>
    <FieldRow :label="c('look.quiet')" :hint="c('look.quietTip')"><Toggle v-model="P.quietToasts" /></FieldRow>
    <FieldRow v-if="host.desktop" :label="t('shellmenu.icons')" :hint="t(host.os === 'linux' ? 'shellmenu.iconsTipLinux' : 'shellmenu.iconsTip')"><Toggle :model-value="prefs.systemIcons === true" data-pref="systemIcons" @update:model-value="(on: boolean) => setPref('systemIcons', on)" /></FieldRow>
    <SandboxRow v-if="SandboxRow && host.desktop && host.os === 'linux'" />
    <FieldRow :label="c('look.order')" :hint="c('look.orderTip')"><Button id="a-order-reset" :label="c('look.reset')" label-key="IconRefresh" :disabled="!ordered" @click="resetOrder" /></FieldRow>
    <FieldRow :label="c('look.notices')" :hint="c('look.noticesTip')"><Button id="a-notices" :label="words.notice.restore" label-key="IconEye" :disabled="!hiddenNotices" @click="restoreNotices" /></FieldRow>
  </Card>
  <ListCard />
  <Card :title="c('look.labels')">
    <FieldRow :label="c('look.buttons')" :hint="c('look.buttonsTip')"><Selector v-model="P.labelsButtons" :items="segItems(labelModes)" size="sm" activation="manual" button-height /></FieldRow>
    <FieldRow :label="c('look.sidebar')"><Selector v-model="P.labelsSidebar" :items="segItems(labelModes)" size="sm" activation="manual" button-height /></FieldRow>
    <FieldRow :label="c('look.tabs')" :hint="c('look.tabsTip')"><Selector v-model="P.labelsTabs" :items="segItems(labelModes)" size="sm" activation="manual" button-height /></FieldRow>
  </Card>
  <Card :title="c('look.colours')">
    <!-- While the rainbow owns the colours the accent row stays visible but dimmed, and its bubble says how to get it back. -->
    <FieldRow class="a-accent" :class="{ dim: prefs.rainbow }" :label="c('look.accent')" :hint="prefs.rainbow ? c('look.accentDimTip') : undefined">
      <template #label><span class="a-dimmable">{{ c('look.accent') }}</span></template>
      <div class="a-dimmable" :inert="prefs.rainbow"><AccentChoice id="a-accent" :label="c('look.accent')" :text="words.accentChoice" :model-value="prefs.accent" @update:model-value="(v) => setPref('accent', v ?? DEFAULT_ACCENT)" /></div>
    </FieldRow>
    <FieldRow :label="words.tone.label">
      <ToneChoice id="a-tone" :label="words.tone.label" :text="words.toneChoice" :model-value="prefs.tone || undefined" @update:model-value="(v) => setPref('tone', v ?? '')" />
    </FieldRow>
    <FieldRow :label="c('look.rainbow')" :hint="c('look.rainbowTip')"><Toggle id="a-rainbow" v-model="rainbow" /></FieldRow>
    <!-- Everything under the rainbow only shows while it is on: a palette editor under a rainbow that is not running offers edits with no effect. -->
    <template v-if="prefs.rainbow">
      <FieldRow v-if="found.disco || prefs.disco" :label="c('look.disco')" :hint="c('look.discoTip')"><Toggle v-model="P.disco" data-pref="disco" /></FieldRow>
      <FieldRow :label="c('look.reactiveMode')" :hint="c('look.reactiveTip')"><Toggle v-model="P.reactive" /></FieldRow>
      <FieldRow :label="c('look.rotate')" :hint="c('look.rotateTip')"><Toggle id="a-rotate" v-model="rotate" /></FieldRow>
      <FieldRow :label="c('look.palette')"><div class="a-swatches">
        <button v-for="(hex, i) in palette" :key="i" class="a-swatch" :style="{ '--c': hex }" :data-palette="i" :data-tip="c('look.paletteN', { n: i + 1 })" :aria-label="c('look.paletteN', { n: i + 1 })" @click="slot($event, i)"></button>
        <button id="a-palette-reset" class="a-reset" :data-tip="c('look.paletteReset')" :aria-label="c('look.paletteReset')" :disabled="same(palette, RAINBOW)" @click="setPref('palette', [...RAINBOW])"><G n="IconResetArrow" /></button>
      </div></FieldRow>
    </template>
  </Card>
  <ColorPicker v-if="pop" :key="pop.anchor.dataset.palette" :model-value="pop.hex" :anchor="pop.anchor" :names="current() === 'de' ? COLOR_NAMES_DE : false" :text="pickerWords()" @input="live" @close="closed" />
</template>
