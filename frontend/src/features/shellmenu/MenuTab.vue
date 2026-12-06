<script setup lang="ts">
// The tile Kontextmenü: the app's own menus row by row, each to show always, only with Shift or never and to move
// within its group, and in the desktop app the rows other programs put into the system's menu.
import { Button, Card, FieldRow, IconButton, Selector } from '@glimstone/vue';
import { lazyComponent } from '@/core/lazy';
import { G, glyphComponent } from '@/core/glyphs';
import { host } from '@/core/host';
import { t } from '@/i18n';
import { segItems } from '@/ui/kit';
import { customised, groups, type MenuKind, move, resetMenu, rowOf, setWhen, type When, whenOf } from './custom';

// The container build leaves the system's half out.
const OthersCard = import.meta.env.DESKTOP ? lazyComponent(() => import('./OthersCard.vue')) : null;

const KINDS: MenuKind[] = ['row', 'list'];
const whenItems = () => segItems<When>([['always', t('shellmenu.always')], ['shift', t('shellmenu.shiftOnly')], ['never', t('shellmenu.never')]]);
const shownGroups = (kind: MenuKind) => groups(kind).map((g) => g.map(rowOf).filter((r) => r !== null)).filter((g) => g.length);
</script>

<template>
  <Card v-for="kind in KINDS" :key="kind" :title="t(`shellmenu.${kind}Title`)" :hint="t(`shellmenu.${kind}Hint`)">
    <div class="sm-groups">
      <div v-for="(g, gi) in shownGroups(kind)" :key="gi" class="sm-group">
        <FieldRow v-for="(r, i) in g" :key="r.id" :label="r.label" :class="{ 'sm-off': whenOf(kind, r.id) === 'never' }" :data-menu-row="`${kind}:${r.id}`">
          <template #label><span class="sm-name"><G :n="r.g" />{{ r.label }}</span></template>
          <span class="sm-acts">
            <IconButton class="sm-move" :glyph="glyphComponent('IconMoveUp')" :tip="t('shellmenu.up', { name: r.label })" :disabled="i === 0" @click="move(kind, r.id, -1)" />
            <IconButton class="sm-move" :glyph="glyphComponent('IconMoveDown')" :tip="t('shellmenu.down', { name: r.label })" :disabled="i === g.length - 1" @click="move(kind, r.id, 1)" />
            <Selector :model-value="whenOf(kind, r.id)" :items="whenItems()" size="sm" activation="manual" inline button-height @update:model-value="(w: When) => setWhen(kind, r.id, w)" />
          </span>
        </FieldRow>
      </div>
    </div>
    <FieldRow :label="t('shellmenu.reset')" :hint="t('shellmenu.resetTip')"><Button :label="t('shellmenu.resetButton')" label-key="IconResetArrow" :disabled="!customised(kind)" @click="resetMenu(kind)" /></FieldRow>
  </Card>
  <OthersCard v-if="OthersCard && host.desktop" />
</template>
