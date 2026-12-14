<script setup lang="ts">
import { Card, SidebarRow } from '@glimstone/vue';
import { computed, reactive, watchEffect } from 'vue';
import NameBody from '@/features/names/NameBody.vue';
import { run } from '@/core/actions';
import { extend } from '@/core/extend';
import { fmtSize } from '@/core/format';
import { G, glyphComponent } from '@/core/glyphs';
import { windowsPaths } from '@/core/host';
import { menu } from '@/core/menu';
import { Render } from '@/core/Render';
import { prefs } from '@/core/prefs';
import { cancelBtn, win } from '@/core/windows';
import { t } from '@/i18n';
import type { Bookmark, TreeItem } from '@/api/types';
import { useListing } from '@/stores/listing';
import { usePanels } from '@/stores/panels';
import { useTrash } from '@/stores/trash';
import { useUser } from '@/stores/user';
import { moveBookmark, renameBookmark, unpin } from './bookmarks';
import { driveGlyph } from './drives';
import { shown } from './entries';
import DriveNameField from './DriveNameField.vue';
import { namingDrive } from './driveNames';
import { hiddenRows, hideItem, isHidden, showRow } from './fixedRows';
import HidePin from './HidePin.vue';
import { folderItems } from './menus';

const F = usePanels();
const listing = useListing();
const user = useUser();
const trash = useTrash();
const cur = computed(() => F.T().path);

const rows = computed(() => {
  const out: { k: TreeItem; depth: number; open: boolean }[] = [];
  const walk = (path: string, depth: number) => {
    for (const k of listing.trees.get(path) ?? []) {
      // The tree of Explorer leaves out what the list hides, such as AppData and $Recycle.Bin.
      if (windowsPaths() && !shown(prefs.showHidden, prefs.showSystem)(k)) continue;
      const open = F.openTree.has(k.path);
      out.push({ k, depth, open });
      if (open) walk(k.path, depth + 1);
    }
  };
  walk('/', 0);
  return out;
});

watchEffect(() => {
  for (const p of ['/', ...F.openTree]) if (!listing.trees.has(p)) listing.tree(p).catch(() => {});
});

const glyphOf = (k: TreeItem, open: boolean) => k.kind ? driveGlyph(k.kind) : k.path === '/net' ? 'IconNetwork' : k.path === '/mnt' ? 'IconDatabase' : k.path === '/boot' ? 'IconFlash' : k.path === '/remotes' ? 'IconCloud'
  : k.remote ? 'IconNetwork' : k.free ? 'IconZFS' : open ? 'IconFolderOpen' : 'IconFolder';
const toggle = (p: string) => (F.openTree.has(p) ? F.openTree.delete(p) : F.openTree.add(p));

function rename(b: Bookmark) {
  const st = reactive({ name: b.name });
  win({
    title: t('side.renameTitle'),
    body: NameBody,
    props: { st, field: 'bmn' },
    foot: [cancelBtn(), { label: t('side.rename'), g: 'IconPencil', primary: true, run: () => {
      const name = st.name.trim();
      if (!name) return false;
      renameBookmark(b, name);
      return true;
    } }],
  });
}

function bookmarkMenu(e: MouseEvent, b: Bookmark) {
  const items = folderItems(b.path);
  menu(e.clientX, e.clientY, [
    items[0]!, items[2]!, items[3]!,
    '-',
    { label: t('side.rename'), g: 'IconPencil', run: () => rename(b) },
    { label: t('side.moveUp'), g: 'IconMoveUp', run: () => moveBookmark(b, -1) },
    { label: t('side.moveDown'), g: 'IconMoveDown', run: () => moveBookmark(b, 1) },
    '-',
    { label: t('side.unpin'), g: 'IconUnlink', run: () => unpin(b) },
  ]);
}

// With nothing hidden there is nothing to choose from, so the plus button pins the current folder at once.
function addOrRestore(e: MouseEvent) {
  const hidden = hiddenRows();
  if (!hidden.length) {
    run('addBookmark');
    return;
  }
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  menu(r.left, r.bottom + 6, [
    { label: t('side.addBookmark'), g: 'IconStar', run: () => run('addBookmark') },
    { head: t('side.hiddenHead') },
    ...hidden.map((h) => ({ label: h.name, g: h.g, run: () => showRow(h.id) })),
  ]);
}
</script>

<template>
  <aside id="side" class="side">
    <Card class="side-card glim-sidebar side-pins" :title="t('side.bookmarks')">
      <button class="ptab add side-add" data-run="addBookmark" :data-tip="t(hiddenRows().length ? 'side.addOrRestore' : 'side.addBookmark')" @click="addOrRestore"><G n="IconAdd" /></button>
      <div id="shortcuts">
        <Render v-for="(row, k) in extend.sideTop" :key="'top' + k" :node="row()" />
        <SidebarRow v-for="(s, i) in user.bookmarks" :key="s.path" class="bm-row" :label="s.name" :glyph="glyphComponent(s.g)" :active="cur === s.path" :data-go="s.path" :data-bm="i" draggable="true" @click="F.reach(s.path)" @contextmenu.prevent.stop="bookmarkMenu($event, s)">
          <template #after><button class="unpin" :data-unpin="i" :data-tip="t('side.unpin')" :aria-label="t('side.unpinLabel', { name: s.name })" @click.stop="unpin(s)"><G n="IconPin" /></button></template>
        </SidebarRow>
        <SidebarRow v-if="!isHidden('trash')" :label="t('side.trash')" :glyph="glyphComponent('IconTrash')" data-run="openTrash" @click="run('openTrash')"
          @contextmenu.prevent.stop="menu($event.clientX, $event.clientY, ['openTrash', '-', hideItem('trash', t('side.trash'))])">
          <template #after><span class="meta glim-num">{{ trash.items.length }}</span><HidePin id="trash" :name="t('side.trash')" /></template>
        </SidebarRow>
        <Render v-for="(row, k) in extend.sideRows" :key="k" :node="row()" />
      </div>
    </Card>
    <Render v-for="(card, k) in extend.sideCards" :key="'card' + k" :node="card()" />
    <Card class="side-card glim-sidebar side-tree" :title="t('side.tree')">
      <div id="tree">
        <template v-for="{ k, depth, open } in rows" :key="k.path">
          <div v-if="namingDrive(k.path, 'tree')" class="glim-nav-row glim-nav-row--tree side-naming" :style="{ '--nav-depth': depth }">
            <span class="tree-tog"></span><G :n="glyphOf(k, open)" /><DriveNameField :path="k.path" />
          </div>
          <SidebarRow v-else :depth="depth" :label="k.label || k.name" :glyph="glyphComponent(glyphOf(k, open))" :active="cur === k.path"
            :data-go="k.path" :data-tip="k.remote" @click="F.go(k.path)" @contextmenu.prevent.stop="menu($event.clientX, $event.clientY, folderItems(k.path, 'tree'))">
            <template #before>
              <button v-if="k.hasDirs" class="tree-tog" :class="{ open }" :data-tog="k.path" :aria-label="open ? t('side.collapse') : t('side.expand')" @click.stop="toggle(k.path)"><G n="IconExpand" /></button>
              <span v-else class="tree-tog"></span>
            </template>
            <template #after>
              <Render v-for="(dec, n) in extend.treeDecorators" :key="n" :node="dec(k.path)" />
              <span v-if="k.free" class="meta glim-num">{{ t('files.free', { size: fmtSize(k.free) }) }}</span>
            </template>
          </SidebarRow>
        </template>
      </div>
    </Card>
  </aside>
</template>
