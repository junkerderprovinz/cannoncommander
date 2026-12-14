import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { McpKey } from '@/api/mcp';
import { winStack } from '@/core/windows';
import { addMessages } from '@/i18n';
import de from '../de.json';
import { renameKey } from './rename';

const top = () => winStack.at(-1)!;
const typed = (name: string) => { (top().props!.st as { name: string }).name = name; };
const verb = () => top().foot.find((f) => f.primary)!;
const key = { id: 'a', label: 'Claude Code' } as McpKey;
const tick = () => new Promise((r) => setTimeout(r, 0));

beforeAll(() => addMessages('config', { de }));
beforeEach(() => { winStack.splice(0); });

describe('renaming an MCP key', () => {
  it('asks in a house window with the key and its name', () => {
    renameKey(key, async () => {});
    expect(top()).toMatchObject({ house: 'name', props: { head: 'Neuer Name für den Schlüssel', st: { name: 'Claude Code' } } });
  });

  it('closes once the server has taken the new name', async () => {
    const save = vi.fn(async () => {});
    renameKey(key, save);
    typed('Claude Code auf Zathallia');
    verb().run!(document.body);
    expect(winStack).toHaveLength(1);
    await tick();
    expect(save).toHaveBeenCalledWith('Claude Code auf Zathallia');
    expect(winStack).toHaveLength(0);
  });

  it('stays open and says at the field why the server refused the name', async () => {
    renameKey(key, async () => { throw new Error('Der Name ist zu lang'); });
    typed('x'.repeat(80));
    verb().run!(document.body);
    await tick();
    expect(winStack).toHaveLength(1);
    expect(top().props!.st).toMatchObject({ taken: true });
    typed('Kurz');
    expect(top().props!.st).toMatchObject({ taken: false });
  });

  it('closes without asking the server when the name stays the same', () => {
    const save = vi.fn(async () => {});
    renameKey(key, save);
    verb().run!(document.body);
    expect(save).not.toHaveBeenCalled();
  });
});
