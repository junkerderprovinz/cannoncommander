import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type App, createApp, h, nextTick } from 'vue';
import WindowHost from './WindowHost.vue';
import { win, winStack } from './windows';

let app: App;
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.glim-window button')].find((b) => b.textContent?.trim() === label);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  winStack.splice(0);
  app = createApp({ render: () => h(WindowHost) });
  app.mount(document.body.appendChild(document.createElement('div')));
});
afterEach(() => {
  app.unmount();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('a foot button that wants a second click', () => {
  it('asks its question on the first click and runs only on the second', async () => {
    const run = vi.fn();
    win({ title: 'Papierkorb leeren', body: 'x', foot: [{ label: 'Leeren', sure: 'Wirklich leeren?', primary: true, run }] });
    await nextTick();
    button('Leeren')!.click();
    await nextTick();
    expect(run).not.toHaveBeenCalled();
    expect(winStack).toHaveLength(1);
    button('Wirklich leeren?')!.click();
    await nextTick();
    expect(run).toHaveBeenCalledOnce();
    expect(winStack).toHaveLength(0);
  });

  it('calms down again when the second click does not come', async () => {
    const run = vi.fn();
    win({ title: 'Papierkorb leeren', body: 'x', foot: [{ label: 'Leeren', sure: 'Wirklich leeren?', primary: true, run }] });
    await nextTick();
    button('Leeren')!.click();
    await nextTick();
    vi.advanceTimersByTime(4000);
    await nextTick();
    expect(button('Wirklich leeren?')).toBeUndefined();
    button('Leeren')!.click();
    await nextTick();
    expect(run).not.toHaveBeenCalled();
  });

  it('tells its window while the question stands, so the window can show what the second click does', async () => {
    const onArm = vi.fn();
    win({ title: 'Löschen', body: 'x', foot: [{ label: 'Endgültig löschen', sure: 'Wirklich löschen?', onArm }, { label: 'In den Papierkorb', primary: true }] });
    await nextTick();
    button('Endgültig löschen')!.click();
    await nextTick();
    expect(onArm).toHaveBeenLastCalledWith(true);
    vi.advanceTimersByTime(4000);
    expect(onArm).toHaveBeenLastCalledWith(false);
    await nextTick();
    button('Endgültig löschen')!.click();
    await nextTick();
    button('In den Papierkorb')!.click();
    expect(onArm).toHaveBeenLastCalledWith(false);
  });
});

describe('a house window', () => {
  it('wears the house frame, sized for its layout', async () => {
    win({ title: 'Konflikte', body: 'x', house: 'choice' });
    await nextTick();
    const card = document.querySelector('.glim-window')!;
    expect(card.classList.contains('win-house')).toBe(true);
    expect(card.classList.contains('win-house--choice')).toBe(true);
  });
});
