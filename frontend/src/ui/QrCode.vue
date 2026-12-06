<script setup lang="ts">
// Black on white in every theme, because many scanners cannot read an inverted code. The white margin is the quiet
// zone the standard asks for.
import qrcode from 'qrcode-generator';
import { computed } from 'vue';

const props = withDefaults(defineProps<{ value: string; size?: number }>(), { size: 128 });
const QUIET = 4;

const code = computed(() => {
  const qr = qrcode(0, 'M');
  qr.addData(props.value);
  qr.make();
  const count = qr.getModuleCount();
  // Runs of dark modules become one rectangle each, so a code is one short path.
  const parts: string[] = [];
  for (let row = 0; row < count; row++) {
    let start = -1;
    for (let col = 0; col <= count; col++) {
      const dark = col < count && qr.isDark(row, col);
      if (dark && start < 0) start = col;
      else if (!dark && start >= 0) {
        parts.push(`M${start + QUIET} ${row + QUIET}h${col - start}v1h-${col - start}z`);
        start = -1;
      }
    }
  }
  return { path: parts.join(''), extent: count + QUIET * 2 };
});
</script>

<template>
  <svg :viewBox="`0 0 ${code.extent} ${code.extent}`" :width="size" :height="size" role="img" aria-hidden="true" shape-rendering="crispEdges">
    <rect :width="code.extent" :height="code.extent" fill="#ffffff" />
    <path :d="code.path" fill="#000000" />
  </svg>
</template>
