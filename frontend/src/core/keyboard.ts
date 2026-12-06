// One keyboard service for the whole app, in the capture phase: windows and menus first, then the page, the key map
// and last the active view.
import { windowIsOpen } from '@glimstone/core';
import { actions, run } from './actions';
import { comboOf, keymap } from './keymap';
import { closeMenu, isMenuOpen } from './menu';
import { openMenuBar } from './menus';
import { currentView, go } from './views';
import { closeWin, winStack } from './windows';

export const typing = (t: EventTarget | null) => !!(t as Element | null)?.closest?.('input, textarea, select, [contenteditable]');

// While something covers the whole app, such as the sign in after a session ran out, its keys stay with it.
let covered = () => false;
export const coverKeys = (fn: () => boolean) => { covered = fn; };

export function handleKey(e: KeyboardEvent) {
  if (covered()) return;
  if (isMenuOpen()) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu();
      // The bar hands focus back to its title, where the next arrow key would open the menu again. Like the
      // prototype, Escape goes back to the file list instead.
      setTimeout(() => {
        const el = document.activeElement as HTMLElement | null;
        if (el?.closest('.menubar')) el.blur();
      });
    }
    return;
  }
  // An open dropdown takes its own keys, so Escape closes the list and not the window or page behind it.
  if (document.querySelector('.glim-select-content[data-state="open"]')) return;
  if (winStack.length) {
    // A locked window leaves Escape to its content, such as the editor's Vim keys.
    if (e.key === 'Escape' && !e.defaultPrevented && !winStack.at(-1)!.locked) { e.preventDefault(); closeWin(); }
    return;
  }
  // A window that draws itself, such as a picker, answers its keys as GlimStone's own windows do.
  if (windowIsOpen()) return;
  // Escape closes an open popover first and leaves the page only when none is open.
  if (e.key === 'Escape' && currentView()?.page && !e.defaultPrevented && !document.querySelector('.a-cpop, .cpick') && !typing(e.target)) {
    e.preventDefault();
    go('files');
    return;
  }
  if (e.key === 'F10' && !e.shiftKey) { e.preventDefault(); openMenuBar(0); return; }
  if (typing(e.target)) return;
  const combo = comboOf(e);
  if (currentView()?.claims?.(combo)) return currentView()!.key?.(e, combo);
  const id = keymap[combo];
  if (id && actions[id]) { e.preventDefault(); run(id); return; }
  currentView()?.key?.(e, combo);
}

export const installKeyboard = () => document.addEventListener('keydown', handleKey, true);
