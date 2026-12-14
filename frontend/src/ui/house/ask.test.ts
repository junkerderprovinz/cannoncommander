import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type App, createApp, h, nextTick } from 'vue';
import WindowHost from '@/core/WindowHost.vue';
import { winStack } from '@/core/windows';
import { houseAsk } from './ask';
import { scene } from './scenes';

let app: App;
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.glim-window button')].find((b) => b.textContent?.trim() === label);

beforeEach(() => {
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  winStack.splice(0);
  app = createApp({ render: () => h(WindowHost) });
  app.mount(document.body.appendChild(document.createElement('div')));
});
afterEach(() => {
  app.unmount();
  vi.unstubAllGlobals();
});

describe('a house question', () => {
  it('shows its picture and question, and runs once the verb is confirmed', async () => {
    const run = vi.fn();
    houseAsk({ art: scene('purge'), head: 'Papierkorb leeren?', sub: '24 Einträge', verb: 'Leeren', g: 'IconEmpty', sure: 'Wirklich leeren?', run });
    await nextTick();
    expect(document.querySelector('.win-house--scene .house-stage svg')).not.toBeNull();
    expect(document.querySelector('.house-head')!.textContent?.trim()).toBe('Papierkorb leeren?');
    button('Leeren')!.click();
    await nextTick();
    button('Wirklich leeren?')!.click();
    await nextTick();
    expect(run).toHaveBeenCalledOnce();
    expect(winStack).toHaveLength(0);
  });

  it('closes from the cross in the corner without running', async () => {
    const run = vi.fn();
    houseAsk({ art: scene('restart'), head: 'Neu starten?', verb: 'Neu starten', g: 'IconRefresh', run });
    await nextTick();
    document.querySelector<HTMLButtonElement>('.house-x')!.click();
    await nextTick();
    expect(run).not.toHaveBeenCalled();
    expect(winStack).toHaveLength(0);
  });
});
