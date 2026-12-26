import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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

  it('turns into a draining danger button while its question stands, as a ConfirmButton does', async () => {
    win({ title: 'Löschen', body: 'x', foot: [{ label: 'Endgültig löschen', sure: 'Wirklich löschen?', run: () => false }] });
    await nextTick();
    expect(button('Endgültig löschen')!.classList).not.toContain('glim-confirm-button--armed');
    button('Endgültig löschen')!.click();
    await nextTick();
    expect(button('Wirklich löschen?')!.classList).toContain('glim-confirm-button--armed');
    button('Wirklich löschen?')!.click();
    await nextTick();
    expect(button('Wirklich löschen?')!.classList).toContain('glim-confirm-button--armed');
  });

  it('drops the danger look when it calms down', async () => {
    win({ title: 'Löschen', body: 'x', foot: [{ label: 'Endgültig löschen', sure: 'Wirklich löschen?' }] });
    await nextTick();
    button('Endgültig löschen')!.click();
    await nextTick();
    vi.advanceTimersByTime(4000);
    await nextTick();
    expect(button('Endgültig löschen')!.classList).not.toContain('glim-confirm-button--armed');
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

  it('keeps its question and turns busy while the window works on the answer', async () => {
    const onArm = vi.fn();
    win({ title: 'Löschen', body: 'x', foot: [{ label: 'Endgültig löschen', sure: 'Wirklich löschen?', onArm, run: () => false }] });
    await nextTick();
    button('Endgültig löschen')!.click();
    await nextTick();
    button('Wirklich löschen?')!.click();
    await nextTick();
    vi.advanceTimersByTime(10000);
    await nextTick();
    expect(button('Endgültig löschen')).toBeUndefined();
    expect(button('Wirklich löschen?')!.getAttribute('aria-busy')).toBe('true');
    expect(onArm).toHaveBeenLastCalledWith(true);
  });

  it('lets go of the question once the window moves on to its next step', async () => {
    const w = win({ title: 'Löschen', body: 'x', foot: [{ label: 'Endgültig löschen', sure: 'Wirklich löschen?', run: () => false }] });
    await nextTick();
    button('Endgültig löschen')!.click();
    await nextTick();
    button('Wirklich löschen?')!.click();
    await nextTick();
    w.foot = [{ label: 'Endgültig löschen', sure: 'Wirklich löschen?', run: () => false }];
    await nextTick();
    expect(button('Endgültig löschen')!.getAttribute('aria-busy')).toBeNull();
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

  it('frames a form under its picture and keeps it wide when it lists much', async () => {
    win({ title: 'Spalten', body: 'x', house: 'form', wide: true });
    await nextTick();
    const card = document.querySelector('.glim-window')!;
    expect(card.classList.contains('win-house--form')).toBe(true);
    expect(card.classList.contains('glim-window--wide')).toBe(true);
    const css = readFileSync(join(__dirname, '..', 'ui', 'house', 'house.css'), 'utf8');
    expect(css).toMatch(/:is\([^)]*\.win-house--form[^)]*\)\.glim-window--wide\s*\{[^}]*max-width:\s*60rem/);
  });
});

describe('a tool or a view window', () => {
  const head = () => document.querySelector<HTMLElement>('.glim-window .house-bar .house-head');
  const corner = () => document.querySelector<HTMLButtonElement>('.glim-window .house-bar .house-x');

  it('leads with its name in a bar of its own, with a close button in the corner', async () => {
    win({ title: 'Doppelte Dateien', body: 'x', house: 'tool', wide: true });
    await nextTick();
    const card = document.querySelector('.glim-window')!;
    expect(card.classList.contains('win-house--tool')).toBe(true);
    expect(head()!.textContent?.trim()).toBe('Doppelte Dateien');
    corner()!.click();
    await nextTick();
    expect(winStack).toHaveLength(0);
  });

  it('follows its name when the window renames itself', async () => {
    const w = win({ title: 'Notizen.md', body: 'x', house: 'view', full: true });
    await nextTick();
    w.title = 'Liste.md';
    w.dot = 'Nicht gespeichert';
    await nextTick();
    expect(head()!.textContent?.trim()).toBe('Liste.md');
    expect(head()!.querySelector('.house-dot')).not.toBeNull();
  });

  it('closes from the corner through its own way out, so a window that guards its close still asks', async () => {
    const leave = vi.fn(() => false as const);
    win({ title: 'Notizen.md', body: 'x', house: 'view', full: true, foot: [{ label: 'Schließen', wayOut: true, run: leave }, { label: 'Speichern', primary: true }] });
    await nextTick();
    corner()!.click();
    await nextTick();
    expect(leave).toHaveBeenCalledOnce();
    expect(winStack).toHaveLength(1);
  });

  it('keeps the bar out of a house window that draws its own head', async () => {
    win({ title: 'Konflikte', body: 'x', house: 'choice' });
    await nextTick();
    expect(head()).toBeNull();
  });
});
