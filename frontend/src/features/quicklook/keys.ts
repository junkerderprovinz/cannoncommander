// The quick look's keys: the arrows walk through the folder, I lays the file's details over the picture, Enter opens
// the file and Space or Escape close it again. They act on the app's window, also when pressed in the quick look's own
// window in the desktop app.
import { windowIsOpen } from '@glimstone/core';
import { nextTick } from 'vue';
import { isMenuOpen } from '@/core/menu';
import { prefs, setPref } from '@/core/prefs';
import { winStack } from '@/core/windows';
import { usePanels } from '@/stores/panels';
import { look } from './state';

const steps: Record<string, number> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

export const lookKey = (key: string) => key === ' ' || key === 'Escape' || key === 'Enter' || key in steps || key.toLowerCase() === 'i';

function step(d: number) {
  const F = usePanels(), tab = F.T(), n = F.entries().length;
  tab.cursor = Math.max(0, Math.min(n - 1, tab.cursor + d));
  nextTick(() => document.querySelector('.panel.active .row.cursor')?.scrollIntoView({ block: 'nearest' }));
}

// A menu or a window above the list keeps its own keys. It reports whether the key was the quick look's.
export function quickKey(key: string): boolean {
  if (!look.open || !lookKey(key) || isMenuOpen() || winStack.length || windowIsOpen()) return false;
  const F = usePanels();
  if (key === ' ' || key === 'Escape') look.open = false;
  else if (steps[key]) step(steps[key]);
  else if (key === 'Enter') {
    const k = F.cursorEntry();
    look.open = false;
    if (k) F.open(F.active, k);
  } else setPref('quickInfo', !prefs.quickInfo);
  return true;
}
