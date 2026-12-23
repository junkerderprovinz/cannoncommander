<script setup lang="ts">
// The containers and VMs a folder or file is in use by, under the question of a window that would take it away.
import { computed } from 'vue';
import type { PathUser } from '@/api/usedby';
import { G } from '@/core/glyphs';
import { plural, t } from '@/i18n';
import { userLine } from './usedby';
import './usedby.css';

const SHOWN = 4;
const props = defineProps<{ users: PathUser[] }>();
const lines = computed(() => props.users.slice(0, props.users.length > SHOWN ? SHOWN - 1 : SHOWN).map(userLine));
const rest = computed(() => props.users.length - lines.value.length);
</script>

<template>
  <div v-if="users.length" class="in-use" role="note">
    <G n="IconWarning" />
    <div>
      <b>{{ t('usedby.head') }}</b>
      <ul>
        <li v-for="line in lines" :key="line">{{ line }}</li>
        <li v-if="rest > 0">{{ plural(rest, 'usedby.more') }}</li>
      </ul>
    </div>
  </div>
</template>
