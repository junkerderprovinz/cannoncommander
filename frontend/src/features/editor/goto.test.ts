import { beforeEach, describe, expect, it, vi } from 'vitest';
import { winStack } from '@/core/windows';
import { addMessages } from '@/i18n';
import de from './de.json';
import en from './en.json';
import { askLine } from './goto';

addMessages('editor', { de, en });

const top = () => winStack.at(-1)!;
const typed = (text: string) => { (top().props!.st as { name: string }).name = text; };
const verb = () => top().foot.find((f) => f.primary)!;

beforeEach(() => { winStack.splice(0); });

describe('Gehe zu Zeile', () => {
  it('asks for the line in a house window with digits and the line the cursor is on', () => {
    askLine(120, 7, () => {});
    expect(top()).toMatchObject({ house: 'name', props: { head: 'Zu welcher Zeile möchtest du?', label: 'Zeile', kind: 'number', st: { name: '7' } } });
    expect(top().props!.sub).toContain('120 Zeilen');
  });

  it('jumps to a line, and to a column after a colon', () => {
    const jump = vi.fn();
    askLine(120, 7, jump);
    typed('12:5');
    verb().run!(document.body);
    expect(jump).toHaveBeenCalledWith(12, 5);
    askLine(120, 7, jump);
    typed('30');
    verb().run!(document.body);
    expect(jump).toHaveBeenLastCalledWith(30, 1);
  });

  it('goes to the last line for a line past the end of the text', () => {
    const jump = vi.fn();
    askLine(120, 7, jump);
    typed('500:3');
    expect(verb().disabled).toBe(false);
    verb().run!(document.body);
    expect(jump).toHaveBeenCalledWith(120, 3);
  });

  it('holds back what is not a line number', () => {
    askLine(120, 7, () => {});
    for (const text of ['abc', '0', '-3', '12:x']) {
      typed(text);
      expect(verb().disabled).toBe(true);
    }
    expect(top().props!.st).toMatchObject({ why: 'Gib eine Zeilennummer ein, etwa 12 oder 12:5' });
  });
});
