import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type App, createApp, h, nextTick } from 'vue';
import WindowHost from '@/core/WindowHost.vue';
import { winStack } from '@/core/windows';
import { addMessages } from '@/i18n';
import de from './de.json';
import en from './en.json';
import { askUnsaved } from './unsaved';

addMessages('editor', { de, en });

let app: App;
const labels = () => [...document.querySelectorAll<HTMLButtonElement>('.glim-modal-foot button')].map((b) => b.textContent?.trim());
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.glim-modal-foot button')].find((b) => b.textContent?.trim() === label)!;
const answers = () => ({ keep: vi.fn(), discard: vi.fn(), save: vi.fn() });

beforeEach(() => {
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  winStack.splice(0);
  app = createApp({ render: () => h(WindowHost) });
  app.mount(document.body.appendChild(document.createElement('div')));
});
afterEach(() => {
  app.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('the question before unsaved text is lost', () => {
  it('names the file under its picture and offers to keep editing, discard or save', async () => {
    askUnsaved(['Notizen.md'], answers());
    await nextTick();
    expect(winStack[0]!.house).toBe('scene');
    expect(document.querySelector('.house-stage svg')).not.toBeNull();
    expect(document.querySelector('.house-head')!.textContent?.trim()).toBe('Notizen.md ist noch nicht gespeichert');
    expect(document.querySelector('.house-sub')!.textContent?.trim()).toBe('Deine Änderungen gehen verloren, wenn du sie verwirfst.');
    expect(labels()).toEqual(['Weiter bearbeiten', 'Verwerfen', 'Speichern']);
  });

  it('counts the files when there are several', async () => {
    askUnsaved(['a.md', 'b.md', 'c.md'], answers());
    await nextTick();
    expect(document.querySelector('.house-head')!.textContent?.trim()).toBe('3 Dateien sind noch nicht gespeichert');
    expect(labels()).toContain('Alle speichern');
  });

  it('discards only on a second click', async () => {
    const a = answers();
    askUnsaved(['Notizen.md'], a);
    await nextTick();
    button('Verwerfen').click();
    await nextTick();
    expect(a.discard).not.toHaveBeenCalled();
    button('Wirklich verwerfen?').click();
    await nextTick();
    expect(a.discard).toHaveBeenCalledOnce();
    expect(winStack).toHaveLength(0);
  });

  it('saves or goes back to the text on one click', async () => {
    const a = answers();
    askUnsaved(['Notizen.md'], a);
    await nextTick();
    button('Speichern').click();
    await nextTick();
    expect(a.save).toHaveBeenCalledOnce();
    askUnsaved(['Notizen.md'], a);
    await nextTick();
    button('Weiter bearbeiten').click();
    await nextTick();
    expect(a.keep).toHaveBeenCalledOnce();
    expect(a.discard).not.toHaveBeenCalled();
  });
});
