import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { type RenameMask, tools } from '@/api/tools';
import { winStack } from '@/core/windows';
import { addMessages } from '@/i18n';
import de from './de.json';
import en from './en.json';
import { savePreset } from './index';
import type { RenameState } from './RenameBody.vue';

addMessages('rename', { de, en });

const mask: RenameMask = { name: '[N] [C]', ext: '[E]', start: 1, step: 1, find: '', repl: '', regex: false, case: 'keep' };
const options = { name: '[N] [C]', ext: '[E]', find: '', repl: '', regex: false, case: 'keep' as const };
const top = () => winStack.at(-1)!;
const typed = (name: string) => { (top().props!.st as { name: string }).name = name; };
const verb = () => top().foot.find((f) => f.primary)!;
const state = (preset = '') => reactive<RenameState>({ o: { ...mask }, rows: [], bad: false, count: 0, own: [{ name: 'Fotos', options }, { name: 'Musik', options }], preset });

beforeEach(() => { winStack.splice(0); });
afterEach(() => vi.restoreAllMocks());

describe('saving a rename pattern as a preset', () => {
  it('asks for its name in a house window', () => {
    savePreset(state());
    expect(top()).toMatchObject({ house: 'name', props: { head: 'Wie soll die Vorlage heißen?', st: { name: '[N] [C]' } } });
  });

  it('offers the preset in use to save over it, and keeps the others apart', () => {
    savePreset(state('own:Fotos'));
    expect(top().props!.st).toMatchObject({ name: 'Fotos', taken: false });
    typed('Musik');
    expect(verb().disabled).toBe(true);
    expect(top().props!.st).toMatchObject({ why: 'Eine Vorlage mit diesem Namen gibt es schon' });
  });

  it('adds a preset under a new name', async () => {
    const saved = vi.spyOn(tools, 'savePresets').mockResolvedValue({} as never);
    const st = state();
    savePreset(st);
    typed('Serien');
    verb().run!(document.body);
    await vi.waitFor(() => expect(st.preset).toBe('own:Serien'));
    expect(saved.mock.calls[0]![0].map((p) => p.name)).toEqual(['Fotos', 'Musik', 'Serien']);
  });
});
