import { componentText } from '@glimstone/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import RenameBody, { type RenameState } from './RenameBody.vue';

let app: ReturnType<typeof createApp> | undefined;
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = '';
});

describe('an own rename preset', () => {
  it('is deleted only on a second press', async () => {
    const dropPreset = vi.fn();
    const st: RenameState = reactive({
      o: { name: '[N]', ext: '[E]', start: 1, step: 1, find: '', repl: '', regex: false, case: 'keep' }, rows: [], bad: false, count: 0,
      own: [{ name: 'Urlaub', options: { name: '[N]', ext: '[E]', start: 1, step: 1, find: '', repl: '', regex: false, case: 'keep' } }], preset: 'own:Urlaub',
    });
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    app = createApp({ render: () => h(RenameBody, { st, savePreset: () => {}, dropPreset }) });
    app.mount(document.body.appendChild(document.createElement('div')));
    await nextTick();
    const button = () => document.querySelector<HTMLButtonElement>('#m-pdel button, button#m-pdel')!;
    button().click();
    await nextTick();
    expect(dropPreset).not.toHaveBeenCalled();
    expect(button().textContent).toContain(componentText('de').confirmButton.delete);
    button().click();
    await nextTick();
    expect(dropPreset).toHaveBeenCalledOnce();
  });
});
