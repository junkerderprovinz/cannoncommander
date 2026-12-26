// A window that is a question: it resolves to the answer of the button pressed, or null when it was left. With hold
// it stays in front once answered, until whoever collects hold closes it.
import { cancelBtn, type FootButton, holdOpen, win, type WinEntry, type WinOptions } from '@/core/windows';

export type Answer<T> = FootButton & { answer?: T };

export function ask<T>(opts: Omit<WinOptions, 'foot' | 'onClose'>, buttons: Answer<T>[], withCancel = true, hold?: WinEntry[]): Promise<T | null> {
  return new Promise((resolve) => {
    let answer: T | null = null;
    const w = win({
      ...opts,
      foot: [...(withCancel ? [cancelBtn()] : []), ...buttons.map((b) => ({ ...b, run: (el: HTMLElement) => {
        const keep = b.run?.(el);
        if (keep === false || b.answer === undefined) return keep;
        answer = b.answer;
        if (!hold) return keep;
        holdOpen(w, b.label, hold);
        resolve(answer);
        return false;
      } }))],
      onClose: () => resolve(answer),
    });
  });
}
