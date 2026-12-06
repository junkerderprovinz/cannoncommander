import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import setup from './index';

const key = (el: Element, k: string) => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
  el.dispatchEvent(e);
  return e.defaultPrevented;
};

beforeAll(() => {
  setActivePinia(createPinia());
  setup();
});
afterEach(() => { document.body.innerHTML = ''; });

describe('the keys in the sidebar', () => {
  it('press the row on Enter', () => {
    document.body.innerHTML = '<aside id="side"><div class="glim-nav-row"><button class="glim-nav-row-main">D</button></div></aside>';
    const press = document.querySelector<HTMLElement>('.glim-nav-row-main')!, clicked = vi.fn();
    press.addEventListener('click', clicked);
    expect(key(press, 'Enter')).toBe(true);
    expect(clicked).toHaveBeenCalled();
  });

  it('leave a field in a row its own keys', () => {
    document.body.innerHTML = '<aside id="side"><div class="glim-nav-row"><input class="rn-field"></div><div class="glim-nav-row"><button class="glim-nav-row-main">E</button></div></aside>';
    const field = document.querySelector('input')!;
    for (const k of ['Enter', ' ', 'ArrowDown', 'Home', 'End', 'ArrowLeft', 'Escape']) expect(key(field, k), k).toBe(false);
  });
});
