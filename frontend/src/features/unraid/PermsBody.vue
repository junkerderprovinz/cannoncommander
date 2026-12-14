<script setup lang="ts">
// The rights repair before it runs: who will own the files, which rights they get, how many there are and which
// folders keep their own owners.
import { FieldRow, Pill, Table } from '@glimstone/vue';
import { computed } from 'vue';
import type { PermsScan } from '@/api/unraid';
import { fmtSize } from '@/core/format';
import { plural, t } from '@/i18n';
import HouseBody from '@/ui/house/HouseBody.vue';
import { scene } from '@/ui/house/scenes';

export interface PermsState { path: string; name: string; scan: PermsScan | null }
// The window holds the route its job will take; the question itself shows the picture.
defineOptions({ inheritAttrs: false });
const props = defineProps<{ st: PermsState; close?: () => void }>();
const art = scene('perms');

const blocked = computed(() => props.st.scan?.blocked);
const affects = computed(() => {
  const s = props.st.scan;
  if (!s) return t('unraid.perms.counting');
  const what = t('unraid.perms.affectsValue', { files: plural(s.files, 'unraid.perms.files'), dirs: plural(s.dirs + 1, 'unraid.perms.dirs') });
  return s.partial ? t('unraid.perms.atLeast', { what }) : what;
});
const kept = computed(() => props.st.scan?.kept ?? []);
</script>

<template>
  <HouseBody v-if="blocked" layout="warn" :art="art" :close="close" :head="t('unraid.perms.blockedTitle')"
    :sub="blocked === 'archive' ? t('unraid.perms.blockedArchive') : t('unraid.perms.blockedText', { path: st.path, own: t(`unraid.perms.reason.${blocked}`) })" />
  <HouseBody v-else layout="warn" :art="art" :close="close" :head="t('unraid.perms.ask', { name: st.name })" :sub="t('unraid.perms.sub')">
    <div class="house-well">
      <FieldRow :label="t('unraid.perms.owner')" :hint="t('unraid.perms.ownerTip')"><span class="bk-val mono">{{ t('unraid.perms.ownerValue') }}</span></FieldRow>
      <FieldRow :label="t('unraid.perms.rights')" :hint="t('unraid.perms.rightsTip')"><span class="bk-val mono">{{ t('unraid.perms.rightsValue') }}</span></FieldRow>
      <FieldRow :label="t('unraid.perms.affects')"><span class="bk-val glim-num">{{ affects }}</span></FieldRow>
    </div>
    <template v-if="st.scan">
      <p class="house-hint">{{ t(kept.length ? 'unraid.perms.keptSome' : 'unraid.perms.keptNone') }}</p>
      <Table v-if="kept.length" class="u-tbl" :label="t('unraid.perms.folder')" :columns="[{ key: 'path' }, { key: 'reason' }, { key: 'size', end: true }]" :rows="kept.map((k) => ({ path: k.path, reason: t(`unraid.perms.reason.${k.reason}`), size: k.size != null ? fmtSize(k.size) || '0 B' : '' }))">
        <template #cell="{ column, value }"><Pill v-if="column.key === 'reason'">{{ value }}</Pill><template v-else>{{ value }}</template></template>
      </Table>
    </template>
  </HouseBody>
</template>
