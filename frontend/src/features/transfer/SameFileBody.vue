<script setup lang="ts">
// Through /mnt/diskN and /mnt/user the same file can sit on both ends of a copy; Unraid then cuts it to 0 bytes.
// This window names the files and offers the two safe ways.
import { segItems } from '@/ui/kit';
import { FieldRow, Selector } from '@glimstone/vue';
import { computed } from 'vue';
import type { UnraidTransferReport } from '@/api/ops';
import { fmtSize } from '@/core/format';
import { plural, t } from '@/i18n';
import { diskName } from '@/features/jobs/label';
import HouseBody from '@/ui/house/HouseBody.vue';
import { scene } from '@/ui/house/scenes';

export interface SafeWay { way: 'disk' | 'share'; disk: string }
const props = defineProps<{ kind: 'copy' | 'move'; from: string; dest: string; trap: NonNullable<UnraidTransferReport['trap']>; st: SafeWay; plan: string; close?: () => void }>();
const fromUser = computed(() => props.from.startsWith('/mnt/user'));
const verb = computed(() => t(`transfer.${props.kind}`));
const ways = computed(() => [['disk', t('transfer.diskToDisk')], ['share', t('transfer.shareToShare')]] as const);
const disks = computed(() => props.trap.targets.map((d) => [d.disk, t('transfer.diskFree', { disk: diskName(d.disk), free: fmtSize(d.free) })] as const));
const art = scene('samefile');
</script>

<template>
  <HouseBody layout="warn" :art="art" :close="close" :head="t('transfer.sameAlert')"
    :sub="t('transfer.sameText', { disk: fromUser ? dest : from, user: fromUser ? from : dest, verb })">
    <div v-if="trap.files.length" class="house-well">
      <table class="house-table glim-num" :aria-label="t('transfer.sameTitle')">
        <tbody>
          <tr v-for="f in trap.files.slice(0, 6)" :key="f.path"><td class="mono">{{ f.path }}</td><td>{{ diskName(f.device) }}</td><td>{{ fmtSize(f.size) }}</td></tr>
        </tbody>
      </table>
      <p v-if="trap.files.length > 6">{{ plural(trap.files.length - 6, 'transfer.more') }}</p>
    </div>
    <FieldRow :label="t('transfer.wayLabel')" :hint="t('transfer.wayTip')"><Selector id="u-way" v-model="st.way" :items="segItems(ways)" size="sm" activation="manual" inline button-height /></FieldRow>
    <div v-if="st.way === 'disk'" id="u-diskrow"><FieldRow :label="t('transfer.targetDisk')" :hint="t('transfer.targetDiskTip', { disk: diskName(trap.device) })"><Selector id="u-disk" v-model="st.disk" :items="segItems(disks)" size="sm" activation="manual" inline button-height /></FieldRow></div>
    <p id="u-plan" class="house-hint">{{ plan }}</p>
  </HouseBody>
</template>
