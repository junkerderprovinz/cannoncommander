import { componentText } from '@glimstone/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import { addMessages } from '@/i18n';
import usedbyDe from '@/features/usedby/de.json';
import usedbyEn from '@/features/usedby/en.json';
import RenameBody, { type RenameState } from './RenameBody.vue';

addMessages('usedby', { de: usedbyDe, en: usedbyEn });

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

describe('the rename window', () => {
  const st = (users?: RenameState['users']): RenameState => reactive({
    o: { name: '[N]', ext: '[E]', start: 1, step: 1, find: '', repl: '', regex: false, case: 'keep' },
    rows: [{ path: '/mnt/user/appdata/plex', old: 'plex', new: 'plex-alt' }], bad: false, count: 1, own: [], preset: '', users,
  });
  const show = async (state: RenameState) => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    app = createApp({ render: () => h(RenameBody, { st: state, savePreset: () => {}, dropPreset: () => {} }) });
    app.mount(document.body.appendChild(document.createElement('div')));
    await nextTick();
  };

  it('names the containers that use what it renames', async () => {
    await show(st([{ kind: 'container', name: 'plex', state: 'running', at: '/config' }]));
    expect(document.querySelector('.in-use li')?.textContent).toBe('Container plex, als /config');
  });

  it('shows no notice while nothing uses the selection', async () => {
    await show(st());
    expect(document.querySelector('.in-use')).toBeNull();
  });
});
