<script setup lang="ts">
// One panel: its tabs on the top edge, the path row with its tools, the list and the footer.
import { BusyRing, GlyphField, IconButton, Meter } from '@glimstone/vue';
import { computed, nextTick, ref, toRaw, watch } from 'vue';
import { actions, run } from '@/core/actions';
import { extend } from '@/core/extend';
import { rootName } from '@/core/host';
import { fmtSize } from '@/core/format';
import { G, glyphComponent } from '@/core/glyphs';
import { menu } from '@/core/menu';
import { prefs } from '@/core/prefs';
import { Render } from '@/core/Render';
import { plural, t } from '@/i18n';
import { useListing } from '@/stores/listing';
import { type Tab, usePanels } from '@/stores/panels';
import { useReorder } from '@/ui/reorder';
import { freeText } from './drives';
import FileList from './FileList.vue';
import { jump } from './keys';
import { tabMenu } from './menus';
import PathBar from './PathBar.vue';
import { inArchive, split } from './paths';
import { VIEWS, viewGlyph } from './views';
import { zoomMod } from './zoom';

const props = defineProps<{ i: number }>();
const F = usePanels();
const listing = useListing();

const P = computed(() => F.P(props.i));
const tab = computed(() => F.T(props.i));
const list = computed(() => F.entries(props.i));
const v = computed(() => F.viewOf(tab.value));
const active = computed(() => props.i === F.active);
const vol = computed(() => F.volume(props.i));
const waiting = computed(() => F.waiting(props.i));

const labelOf = (tb: Tab) => extend.tabLabels.reduce<{ name: string; g?: string } | null>((got, fn) => got ?? fn(tb), null);
const folderName = (path: string) => (listing.placeLabel(path) || split(path).pop() || rootName()).replace('::', '');
const tabName = (tb: Tab) => labelOf(tb)?.name ?? folderName(tb.path);
const used = (free: number, total: number) => `${Math.round((1 - free / total) * 100)}%`;

function activate() {
  if (!active.value && !prefs.quickview) F.active = props.i;
}
function closeTab(k: number) {
  const p = P.value;
  p.tabs.splice(k, 1);
  p.cur = Math.min(p.cur, p.tabs.length - 1);
}
// A tab has no id of its own, so the drag names each by the object it is.
const tabIds = new WeakMap<Tab, string>();
let lastId = 0;
const idOf = (tb: Tab) => {
  const raw = toRaw(tb);
  if (!tabIds.has(raw)) tabIds.set(raw, String(++lastId));
  return tabIds.get(raw)!;
};
const bar = ref<HTMLElement | null>(null);
const drag = useReorder({
  ids: () => P.value.tabs.map(idOf), list: bar, attr: 'data-tab-id', arm: 'move',
  onReorder: (ids) => {
    const p = P.value, open = p.tabs[p.cur];
    p.tabs = ids.map((id) => p.tabs.find((tb) => idOf(tb) === id)!);
    p.cur = p.tabs.indexOf(open!);
  },
});
const shownTabs = computed(() => drag.order.value.map((id) => P.value.tabs.find((tb) => idOf(tb) === id)!).filter(Boolean));
const at = (tb: Tab) => P.value.tabs.indexOf(tb);
function press(e: PointerEvent, tb: Tab) {
  if (!(e.target as Element).closest('.x')) drag.press(e, idOf(tb));
}
function pick(e: MouseEvent, tb: Tab) {
  if (!drag.endsDrag(e)) P.value.cur = at(tb);
}
function middle(e: MouseEvent, k: number) {
  if (e.button !== 1 || P.value.tabs.length < 2) return;
  e.preventDefault();
  closeTab(k);
}
function onTabMenu(e: MouseEvent, k: number) {
  F.active = props.i;
  P.value.cur = k;
  tabMenu(e.clientX, e.clientY);
}
function viewMenu(e: MouseEvent) {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  menu(r.right - 230, r.bottom + 6, VIEWS.map(([id]) => 'view-' + id));
}

// The filter field keeps the focus while the list below follows each letter.
const qf = ref<InstanceType<typeof GlyphField> | null>(null);
watch(() => tab.value.qf && active.value, async (open) => {
  if (!open) return;
  await nextTick();
  qf.value?.input?.focus();
  qf.value?.input?.setSelectionRange(tab.value.filter.length, tab.value.filter.length);
}, { immediate: true });
function onFilter(e: Event) {
  Object.assign(tab.value, { filter: (e.target as HTMLInputElement).value, cursor: 0 });
}
function filterKey(e: KeyboardEvent) {
  if (e.key === 'Escape') { e.preventDefault(); closeFilter(); }
  if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); document.querySelector<HTMLElement>('.panel.active .list')?.focus(); }
}
const closeFilter = () => Object.assign(tab.value, { qf: false, filter: '', cursor: 0 });
function toggleDeep() {
  Object.assign(tab.value, { deep: tab.value.deep === false, cursor: 0 });
  qf.value?.input?.focus();
}

const marked = computed(() => list.value.filter((k) => !k.up && tab.value.marked.has(k.name)));
// Folders the index has not measured yet leave the sum short, so it says so rather than give it as the whole.
const markedText = computed(() => {
  const n = marked.value.length, size = fmtSize(marked.value.reduce((a, k) => a + k.size, 0));
  if (!marked.value.some((k) => k.sizeUnknown)) return t('files.marked', { n, size });
  return size ? t('files.markedAtLeast', { n, size }) : t('files.markedUnmeasured', { n });
});
const count = computed(() => {
  const n = list.value.filter((k) => !k.up).length, tb = tab.value;
  return plural(n, tb.filter || tb.smart ? 'files.hits' : tb.flat ? 'files.flatCount' : 'files.objects');
});
</script>

<template>
  <section class="panel glim-card" :class="{ active }" :data-panel="i" @click.capture="activate">
    <div ref="bar" class="ptabs" @dblclick.self="F.active = i; run('newTab')">
      <button v-for="tb in shownTabs" :key="idOf(tb)" class="ptab" :class="[drag.look(idOf(tb)), { cur: at(tb) === P.cur }]" :data-tab="at(tb)" :data-tab-id="idOf(tb)" :data-tip="tb.path + (tb.locked ? t('files.lockedSuffix') : '')"
        @pointerdown="press($event, tb)" @click="pick($event, tb)" @contextmenu.prevent="onTabMenu($event, at(tb))" @mousedown.middle.prevent @auxclick="middle($event, at(tb))">
        <G v-if="labelOf(tb)?.g" :n="labelOf(tb)!.g!" /><G v-if="tb.locked" n="IconPin" />{{ tabName(tb) }}<span v-if="P.tabs.length > 1" class="x" :data-close="at(tb)" :data-tip="t('files.closeTab')" @click.stop="closeTab(at(tb))"><G n="IconClose" /></span>
      </button>
      <button class="ptab add" data-newtab :data-tip="t('files.newTab')" @click="F.active = i; run('newTab')"><G n="IconAdd" /></button>
    </div>
    <div class="crumbs">
      <IconButton :tip="t('files.backTip')" :glyph="glyphComponent('IconBack')" data-run="back" @click="F.active = i; run('back')" />
      <IconButton :tip="t('files.upTip')" :glyph="glyphComponent('IconBack')" data-run="up" @click="F.active = i; run('up')" />
      <IconButton :tip="t('files.refreshTip')" :glyph="glyphComponent('IconRefresh')" data-run="refresh" @click="F.active = i; run('refresh')" />
      <PathBar :i="i" />
      <span class="tools">
        <GlyphField v-if="tab.qf" :id="`qf-${i}`" ref="qf" class="qfilter" :glyph="glyphComponent('IconSearch')" :label="t('files.filterLabel')" :model-value="tab.filter" :placeholder="t('files.filterPlaceholder')" spellcheck="false" autocomplete="off" @input="onFilter" @keydown="filterKey">
          <template #after>
          <IconButton v-if="tab.filter && actions.saveSearch" :tip="t('files.filterSave')" :glyph="glyphComponent('IconSave')" data-qfsave @click="run('saveSearch')" />
          <button class="qdeep" :class="{ on: tab.deep !== false }" :aria-pressed="tab.deep !== false" :aria-label="t('files.filterDeepLabel')" data-qfdeep
            :data-tip="tab.deep === false ? t('files.filterHere') : t('files.filterDeep')" @click="toggleDeep"><G n="IconFolderOpen" /></button>
          <IconButton :tip="t('files.filterClose')" :glyph="glyphComponent('IconClose')" data-qfclose @click="closeFilter" />
          <Render v-for="(slot, n) in extend.filterSlots" :key="n" :node="slot(i)" />
          </template>
        </GlyphField>
        <IconButton v-else :tip="t('files.searchTip')" :glyph="glyphComponent('IconSearch')" data-run="quickFilter" @click="F.active = i; run('quickFilter')" />
        <IconButton :tip="t('files.labelsTip')" :glyph="glyphComponent('IconHash')" data-labelsmenu @click="run('labelsMenu')" />
        <IconButton :tip="t('files.viewTip', { name: t(`views.${v}`), mod: zoomMod() })" :glyph="glyphComponent(viewGlyph(v))" data-viewmenu @click="F.active = i; viewMenu($event)" />
        <IconButton v-if="prefs.dual" :tip="t('files.equalTip')" :glyph="glyphComponent('IconSync')" data-run="equalPanels" @click="F.active = i; run('equalPanels')" />
      </span>
    </div>
    <Render v-for="(bar, n) in extend.panelBars" :key="n" :node="bar(i)" />
    <div class="lwrap">
      <FileList :key="tab.path + v" :i="i" :class="{ waiting }" :aria-busy="!!waiting" />
      <div v-if="waiting" class="pwait glim-card" role="status" :aria-label="t('files.openingFolder', { name: folderName(waiting) })"><BusyRing size="large" :delay="0" /><span>{{ t('files.opening') }}</span></div>
    </div>
    <div class="lfoot glim-num">
      <span v-if="marked.length">{{ markedText }}<button class="lclear" data-run="unselect" :data-tip="t('files.unselectTip')" :aria-label="t('files.unselect')" @click="run('unselect')"><G n="IconClose" /></button></span>
      <span v-else>{{ count }}</span>
      <span v-if="prefs.dual" class="pdots" aria-hidden="true"><i v-for="n in [0, 1]" :key="n" :class="{ on: n === i }" :data-pswitch="n" @click="F.active = n"></i></span>
      <Render v-for="(slot, n) in extend.footerSlots" :key="n" :node="slot(i)" />
      <span class="grow"></span>
      <span v-if="inArchive(tab.path)">{{ t('files.inArchive') }}</span>
      <button v-else-if="vol" class="lfree" :data-du="vol.path" :data-tip="t('files.diskUsage', { name: vol.label || vol.path })" @click="run('diskUsage', vol.path)">
        <span>{{ freeText(vol) }}</span><Meter quiet size="small" :value="1 - vol.free / vol.total" :label="vol.label || vol.path" :value-text="t('files.free', { size: fmtSize(vol.free) })" />
      </button>
    </div>
    <div v-if="active && jump.text" class="tjump glim-card" :class="{ miss: !jump.found }" role="status">
      <G n="IconSearch" /><span class="mono">{{ jump.text }}</span><small>{{ jump.found ? t('files.jumpNext') : t('files.jumpMiss') }}</small>
    </div>
  </section>
</template>
