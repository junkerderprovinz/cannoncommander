import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type App, createApp, h, nextTick } from 'vue';
import WindowHost from '@/core/WindowHost.vue';
import { winStack } from '@/core/windows';
import { addMessages } from '@/i18n';
import { askSteps } from './askSteps';
import de from './de.json';

let app: App;
beforeAll(() => addMessages('diskusage', { de }));
beforeEach(() => {
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  winStack.splice(0);
  app = createApp({ render: () => h(WindowHost) });
  app.mount(document.body.appendChild(document.createElement('div')));
});
afterEach(() => {
  app.unmount();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

const q = (sel: string) => document.querySelector<HTMLElement>(sel);
const verb = () => [...document.querySelectorAll<HTMLButtonElement>('.win-house [data-f]')].at(-1)!;
const press = async () => {
  verb().click();
  await nextTick();
};

describe('the storeroom question', () => {
  it('shows what goes into the storeroom with one line for each step, and agrees on one click', async () => {
    const answer = askSteps('store', ['alt kommt in die Abstellkammer', 'Image ohne Tag wird endgültig entfernt']);
    await nextTick();
    expect(q('.win-house--scene [data-part="box"]')).not.toBeNull();
    expect(q('.house-head')!.textContent).toBe('2 Einträge wegräumen?');
    expect(q('.house-sub')!.textContent).toBe('Was sich nicht neu laden lässt, wartet in der Abstellkammer, bis du es zurückholst.');
    expect([...document.querySelectorAll('.house-well p')].map((p) => p.textContent)).toEqual(['alt kommt in die Abstellkammer', 'Image ohne Tag wird endgültig entfernt']);
    await press();
    expect(await answer).toBe(true);
  });

  it('asks a second time before anything is removed for good', async () => {
    const answer = askSteps('discard', ['frueher wird endgültig entfernt']);
    await nextTick();
    expect(q('.win-house--scene [data-part="gone"]')).not.toBeNull();
    expect(q('.house-head')!.textContent).toBe('1 Eintrag endgültig entfernen?');
    expect(q('.house-sub')!.textContent).toBe('Nichts davon lässt sich danach zurückholen.');
    await press();
    expect(verb().textContent?.trim()).toBe('Wirklich entfernen?');
    expect(winStack).toHaveLength(1);
    await press();
    expect(await answer).toBe(true);
  });

  it('brings back nothing when the window is left', async () => {
    const answer = askSteps('restore', ['frueher kommt zurück nach /mnt/user/appdata/frueher']);
    await nextTick();
    expect(q('.win-house--scene [data-part="folder"]')).not.toBeNull();
    expect(q('.house-head')!.textContent).toBe('1 Eintrag zurückholen?');
    q('.house-x')!.click();
    expect(await answer).toBe(false);
  });
});
