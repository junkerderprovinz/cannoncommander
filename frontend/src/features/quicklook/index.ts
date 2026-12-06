// Quick look on the space bar, its keys in keys.ts. In the desktop app on Windows and Linux it opens in a window of
// its own; see desktop.ts.
import './quicklook.css';
import { getActivePinia } from 'pinia';
import { createApp, watch } from 'vue';
import { action } from '@/core/actions';
import { typing } from '@/core/keyboard';
import { tl } from '@/i18n';
import { usePanels } from '@/stores/panels';
import { quickKey } from './keys';
import QuickLook from './QuickLook.vue';
import { look } from './state';

const focusList = () => document.querySelector<HTMLElement>('.panel.active .list')?.focus();

// While the preview is up it takes the list's keys, but a field keeps its own.
function onKey(e: KeyboardEvent) {
  if (typing(e.target) || !quickKey(e.key)) return;
  e.preventDefault();
  e.stopImmediatePropagation();
}

export default function setup() {
  action('quickLook', { label: tl('quicklook.title'), g: 'IconEye', key: ' ', when: () => !!usePanels().cursorEntry(), run: () => {
    if (usePanels().cursorEntry()) look.open = true;
  } });
  addEventListener('keydown', onKey, true);
  watch(() => look.open, (open) => { if (!open) focusList(); });
  // Its own small app on the body, sharing the store, so the shell's frame needs no slot for it.
  const host = document.body.appendChild(document.createElement('div'));
  const pinia = getActivePinia();
  const app = createApp(QuickLook);
  if (pinia) app.use(pinia);
  app.mount(host);
}
