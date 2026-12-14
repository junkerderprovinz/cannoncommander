<script setup lang="ts">
// The files of a transfer that are hard links, and what the transfer does to them.
import type { UnraidTransferReport } from '@/api/ops';
import { fmtSize } from '@/core/format';
import { plural, t } from '@/i18n';
import HouseBody from '@/ui/house/HouseBody.vue';
import { scene } from '@/ui/house/scenes';

defineProps<{ kind: 'copy' | 'move'; dest: string; links: NonNullable<UnraidTransferReport['links']>; linkable: boolean; close?: () => void }>();
const art = scene('links');
</script>

<template>
  <HouseBody layout="warn" :art="art" :close="close"
    :head="kind === 'copy' ? t('transfer.linksCopy') : t('transfer.linksMove')"
    :sub="kind === 'copy' ? t('transfer.linksCopyText', { size: fmtSize(links.extra) }) : t('transfer.linksMoveText', { dest, size: fmtSize(links.extra) })">
    <div class="house-well">
      <table class="house-table glim-num" :aria-label="t('transfer.linksTitle')">
        <tbody>
          <tr v-for="f in links.files.slice(0, 6)" :key="f.path">
            <td><span class="mono">{{ f.path }}</span><span class="u-also">{{ t('transfer.linksAlso') }} {{ f.others.join(', ') }}</span></td>
            <td>{{ fmtSize(f.size) }}</td>
          </tr>
        </tbody>
      </table>
      <p v-if="links.files.length > 6">{{ plural(links.files.length - 6, 'transfer.more') }}</p>
    </div>
    <p v-if="!linkable" class="house-hint">{{ t('transfer.linksNo') }}</p>
  </HouseBody>
</template>
