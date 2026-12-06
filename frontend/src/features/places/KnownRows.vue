<script setup lang="ts">
// The folders every user has, above the pinned ones, as in Explorer's quick access and the places of Linux file
// managers.
import { SidebarRow } from '@glimstone/vue';
import { computed } from 'vue';
import { glyphComponent } from '@/core/glyphs';
import { host, windowsPaths } from '@/core/host';
import { menu } from '@/core/menu';
import { hideItem, isHidden } from '@/files/fixedRows';
import HidePin from '@/files/HidePin.vue';
import { folderItems } from '@/files/menus';
import { nativePath } from '@/files/paths';
import { usePanels } from '@/stores/panels';
import { PLACE_GLYPHS, placeName, places } from './store';

const F = usePanels();
const rows = computed(() => places.folders.filter((p) => !isHidden(p.kind)).map((p) => ({ ...p, name: placeName(p) })));
</script>

<template>
  <template v-if="host.desktop">
    <SidebarRow v-for="p in rows" :key="p.path" :label="p.name" :glyph="glyphComponent(PLACE_GLYPHS[p.kind])" :active="F.T().path === p.path"
      :data-go="p.path" :data-place="p.kind" :data-tip="nativePath(p.path, windowsPaths())" @click="F.go(p.path)"
      @contextmenu.prevent.stop="menu($event.clientX, $event.clientY, [...folderItems(p.path), '-', hideItem(p.kind, p.name)])">
      <template #after><HidePin :id="p.kind" :name="p.name" /></template>
    </SidebarRow>
  </template>
</template>
