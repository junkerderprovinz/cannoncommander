import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { ops } from '@/api/ops';
import { usedby } from '@/api/usedby';
import { actions } from '@/core/actions';
import { menuState } from '@/core/menu';
import { type WinEntry, winStack } from '@/core/windows';
import { loadFeatures } from '@/features';
import { registerFileActions } from '@/files/actions';
import type { Entry } from '@/files/entries';
import { rowMenu } from '@/files/menus';
import { usePanels } from '@/stores/panels';

const files = [{ name: 'a.jpg', size: 2048 }, { name: 'b.jpg', size: 1024 }] as Entry[];

beforeAll(() => {
  setActivePinia(createPinia());
  usePanels();
  registerFileActions();
  loadFeatures();
});

let app: ReturnType<typeof createApp> | undefined;
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = '';
  winStack.splice(0);
  vi.restoreAllMocks();
});

async function open(id: string, pf: object = { conflicts: [], bytes: 3072 }, users: object = {}) {
  vi.spyOn(usePanels(), 'sel').mockReturnValue(files);
  vi.spyOn(usedby, 'of').mockResolvedValue(users as never);
  vi.spyOn(ops, 'preflight').mockResolvedValue(pf as never);
  await actions[id]!.run();
  const w = winStack.at(-1)!;
  app = createApp({ render: () => h('div', [h(w.body as never, w.props), w.startBody ? h(w.startBody as never, w.props) : null]) });
  app.mount(document.body.appendChild(document.createElement('div')));
  for (let i = 0; i < 4; i++) await nextTick();
  return w;
}
const text = (sel: string) => document.querySelector(sel)?.textContent?.trim();
const labels = (w: WinEntry) => w.foot.filter((f) => f.label).map((f) => f.label);

describe('the copy window', () => {
  it('asks what to copy along the way to the target, and nothing about names that exist or how to copy', async () => {
    const w = await open('copy');
    expect(w.house).toBe('route');
    expect(text('.house-head')).toBe('2 Objekte kopieren?');
    expect([...document.querySelectorAll('.house-end figcaption')].map((f) => f.textContent?.trim())).toHaveLength(2);
    expect(document.querySelector('.house-main #dest')).not.toBeNull();
    expect(document.querySelector('#clash, #how')).toBeNull();
    expect(w.props!.st).not.toHaveProperty('way');
    expect(labels(w)).toEqual(['Abbrechen', 'Kopieren']);
  });

  it('keeps the check after the copy at the start of its foot', async () => {
    await open('copy');
    expect(document.body.textContent).toContain('Danach prüfen');
  });

  it('asks the same for a move', async () => {
    await open('move');
    expect(text('.house-head')).toBe('2 Objekte verschieben?');
  });

  it('names the containers that use what a move takes away', async () => {
    usePanels().T().path = '/mnt/user/Fotos';
    await open('move', undefined, { '/mnt/user/Fotos/a.jpg': [{ kind: 'container', name: 'immich', at: '/photos/a.jpg' }] });
    expect(usedby.of).toHaveBeenCalledWith(['/mnt/user/Fotos/a.jpg', '/mnt/user/Fotos/b.jpg']);
    expect(text('.in-use li')).toBe('Container immich, als /photos/a.jpg');
  });

  it('asks nobody about the users of what it only copies', async () => {
    await open('copy');
    expect(usedby.of).not.toHaveBeenCalled();
    expect(document.querySelector('.in-use')).toBeNull();
  });

  it('crosses out the disk that has no room, says why and offers one that has', async () => {
    const space = { problem: 'bigFile', share: 'Fotos', allocator: 'highwater', floor: 0, total: 3072, biggest: { path: '/a.jpg', size: 2048 }, room: 0, disk: 'disk3', free: 1024, roomy: 'disk5', roomyFree: 2 ** 40 };
    usePanels().T().path = '/mnt/user/Fotos';
    const w = await open('copy', { conflicts: [], bytes: 3072, unraid: { space, linkable: false, wakes: [] } });
    await vi.waitFor(() => expect((w.props!.st as { pf: unknown }).pf).toBeTruthy());
    await nextTick();
    expect(text('.house-head')).toBe('Das passt so nicht');
    expect(document.querySelectorAll('.house-end:last-child .house-pic')).toHaveLength(2);
    expect(document.querySelector('[data-space-disk="disk5"]')).not.toBeNull();
    expect(labels(w)).toEqual(['Abbrechen', 'Trotzdem kopieren']);
    expect(w.foot.some((f) => f.primary)).toBe(false);
    expect(document.body.textContent).not.toContain('Danach prüfen');
  });
});

describe('a hard link', () => {
  it('has its own row in the right-click menu with Shift', () => {
    vi.spyOn(usePanels(), 'sel').mockReturnValue(files);
    rowMenu(10, 10, true);
    expect((menuState.list ?? []).some((e) => typeof e === 'object' && 'id' in e && e.id === 'hardlink')).toBe(true);
  });

  it('opens its own window along the way that says what a hard link is', async () => {
    const w = await open('hardlink');
    expect(w.title).toBe('Hart verlinken');
    expect(w.house).toBe('route');
    expect(text('.house-head')).toBe('2 Objekte hart verlinken?');
    expect(document.body.textContent).toContain('zweiter Name');
    expect(w.foot.find((f) => f.primary)?.label).toBe('Als harten Link anlegen');
  });
});
