import { prefs } from '@/core/prefs';
import type { Tab } from '@/stores/panels';
import type { Entry } from './entries';

// What a click on row idx does to the marks. As in a commander, a click only moves the cursor and Ctrl or Shift mark;
// as in Explorer, a click marks the entry alone. picked tells that the cursor stands where the click before put it,
// so a Ctrl click keeps that entry chosen instead of dropping it for the new one.
export function markByClick(tab: Tab, list: Entry[], idx: number, keys: { shift: boolean; ctrl: boolean }, picked: boolean) {
  const k = list[idx]!;
  if (keys.shift) {
    const [a, b] = [Math.min(tab.cursor, idx), Math.max(tab.cursor, idx)];
    if (prefs.clickSelect) tab.marked = new Set();
    for (let n = a; n <= b; n++) if (!list[n]!.up) tab.marked.add(list[n]!.name);
  } else if (keys.ctrl) {
    const before = list[tab.cursor];
    if (picked && !tab.marked.size && before && !before.up && tab.cursor !== idx) tab.marked.add(before.name);
    if (!k.up) tab.marked.has(k.name) ? tab.marked.delete(k.name) : tab.marked.add(k.name);
  } else if (prefs.clickSelect) {
    tab.marked = k.up ? new Set() : new Set([k.name]);
  }
}
