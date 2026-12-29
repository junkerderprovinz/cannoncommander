import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, type Item, toItem } from '@/api/client';
import { tools } from '@/api/tools';
import { host } from '@/core/host';
import { winStack } from '@/core/windows';
import { useListing } from '@/stores/listing';
import { usePanels } from '@/stores/panels';
import { createShortcuts, keepOnDevice } from './index';

const item = (name: string, cloud?: Item['cloud']): Item => ({ name, dir: false, size: 0, time: 0, mode: '0644', owner: '', group: '', ...(cloud ? { cloud } : {}) });

beforeEach(() => { setActivePinia(createPinia()); });

describe('a file of the cloud', () => {
  it('stays on the device or gives its space back by the pinned attribute', async () => {
    const attrs = vi.spyOn(tools, 'attrs').mockResolvedValue({ changed: 2 });
    keepOnDevice([item('a.jpg', 'online'), { ...item('b.jpg', 'local'), at: '/C/Bilder/2025' }], '/C/Bilder', true);
    keepOnDevice([item('c.jpg', 'pinned')], '/C/Bilder', false);
    await Promise.resolve();
    expect(attrs.mock.calls).toEqual([
      [{ paths: ['/C/Bilder/a.jpg', '/C/Bilder/2025/b.jpg'], flags: { pinned: true } }],
      [{ paths: ['/C/Bilder/c.jpg'], flags: { pinned: false } }],
    ]);
  });
});

describe('shortcuts in a protected folder', () => {
  beforeEach(async () => {
    Object.assign(host, { desktop: true, os: 'windows' });
    history.replaceState(null, '', '/#/C/Programme');
    winStack.splice(0);
    const file = (name: string) => toItem({ name, dir: false, size: 1, mtime: '2026-11-08T10:00:00Z', mode: '644' });
    vi.spyOn(api, 'fsList').mockImplementation(async (path) => ({ path, items: [file('a.exe'), file('b.exe')], etag: 'x' }));
    vi.spyOn(api, 'fsTree').mockResolvedValue({ path: '/', items: [] });
    await useListing().load('/C/Programme');
  });
  afterEach(() => {
    Object.assign(host, { desktop: false, os: '' });
    vi.restoreAllMocks();
  });

  it('asks for administrator rights once for all of them', async () => {
    const made = vi.spyOn(tools, 'shortcut').mockImplementation(async (_, path, elevate) => {
      if (!elevate) throw new ApiError(403, { type: 'about:blank', title: 'Forbidden', status: 403, code: 'denied' });
      return { path };
    });
    usePanels().T().marked = new Set(['a.exe', 'b.exe']);
    const all = createShortcuts();
    await vi.waitFor(() => expect(winStack).toHaveLength(1));
    winStack[0]!.foot.find((f) => f.primary)!.run!(document.body);
    winStack[0]!.close();
    await all;
    expect(winStack).toHaveLength(0);
    expect(made.mock.calls.map(([target, , elevate]) => [target, elevate])).toEqual([
      ['/C/Programme/a.exe', undefined], ['/C/Programme/a.exe', true], ['/C/Programme/b.exe', true],
    ]);
  });
});
