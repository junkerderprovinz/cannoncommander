import { watchButtonRowFit } from '@glimstone/core';
import type { Directive } from 'vue';

const stops = new WeakMap<HTMLElement, () => void>();

export const vButtonRow: Directive<HTMLElement> = {
  mounted(el) {
    el.classList.add('glim-button-row');
    stops.set(el, watchButtonRowFit(el));
  },
  unmounted(el) {
    stops.get(el)?.();
  },
};
