<script setup lang="ts">
// The storeroom's question in a house window, with one line for each step of the server's plan below it.
import HouseBody from '@/ui/house/HouseBody.vue';

defineProps<{ head: string; sub: string; art: string; lines: string[]; close?: () => void }>();
</script>

<template>
  <HouseBody :head="head" :sub="sub" :art="art" :close="close">
    <div class="house-well"><p v-for="(line, k) in lines" :key="k">{{ line }}</p></div>
  </HouseBody>
</template>
