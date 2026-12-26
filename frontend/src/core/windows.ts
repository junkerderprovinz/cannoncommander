// The stack of open windows, opened from anywhere with win(); WinFrame.vue draws each with GlimStone's Window.
import { type Component, markRaw, shallowReactive } from 'vue';
import { t } from '@/i18n';
import { closeMenu } from './menu';

// wayOut marks a button that leaves the window by itself, so Window adds no Abbrechen or Schließen beside it. tone colours
// a button that carries a verdict, such as a connection test that worked or failed.
export interface FootButton {
  label?: string; g?: string; primary?: boolean; disabled?: boolean; busy?: boolean; wayOut?: boolean; start?: string; tone?: 'ok' | 'danger'; attrs?: Record<string, string>;
  // What the button asks on its first click; only a second click runs it.
  sure?: string;
  // Told when that question goes up and when it calms down again.
  onArm?: (on: boolean) => void;
  run?: (el: HTMLElement) => unknown;
}
export interface WinOptions {
  title: string;
  // The name of a dot after the title, for a file with unsaved changes.
  dot?: string;
  // A string is markup; a component gets `props` and a `close` prop.
  body: string | Component;
  props?: Record<string, unknown>;
  foot?: FootButton[];
  // A component at the start of the foot, before its buttons, which gets the same props as the body.
  startBody?: Component;
  wide?: boolean;
  full?: boolean;
  cls?: string;
  // A house window leads with a picture and its question instead of the notch, in the frame its layout needs. A tool
  // or a view leads with its name alone.
  house?: 'scene' | 'route' | 'name' | 'choice' | 'warn' | 'form' | 'tool' | 'view';
  // Off for a window that a stray click beside it must not put away; Escape and the foot still close it.
  closeOnBackdrop?: boolean;
  onOpen?: (el: HTMLElement, close: () => void) => void;
  onClose?: () => void;
}
// A window that walks through steps changes its body props and foot while open; a locked one stays until its own
// button closes it, so a code shown only once cannot be lost to a stray Esc.
export interface WinEntry extends WinOptions { id: number; foot: FootButton[]; el: HTMLElement | null; locked: boolean; close: () => void }

export const winStack = shallowReactive<WinEntry[]>([]);
let next = 1;

export const cancelBtn = (): FootButton => ({ label: t('core.cancel'), g: 'IconClose' });
export const closeBtn = (): FootButton => ({ label: t('core.close'), g: 'IconClose' });
export const isWayOut = (f: FootButton) => !!f.wayOut || (!!f.label && [t('core.cancel'), t('core.close'), t('core.done')].includes(f.label));

export function win(opts: WinOptions): WinEntry {
  closeMenu();
  const entry: WinEntry = shallowReactive({
    ...opts,
    body: typeof opts.body === 'string' ? opts.body : markRaw(opts.body),
    id: next++,
    foot: opts.foot || [],
    el: null,
    locked: false,
    close: () => {
      const i = winStack.indexOf(entry);
      if (i < 0) return;
      winStack.splice(i, 1);
      opts.onClose?.();
      document.querySelector<HTMLElement>('.panel.active .list')?.focus();
    },
  });
  winStack.push(entry);
  return entry;
}

export const closeWin = () => winStack.at(-1)?.close();

// A question that has its answer stays in front, quiet and with the pressed button busy, until what it led to shows.
// hold collects it for whoever closes it then, so the window under it never comes back in between.
export function holdOpen(w: WinEntry, pressed: string | undefined, hold: WinEntry[]) {
  w.foot = w.foot.map((f) => (f.label ? { ...f, disabled: true, busy: f.label === pressed } : f));
  w.locked = true;
  hold.push(w);
}
