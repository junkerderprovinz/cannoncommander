import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { usePanels } from '@/stores/panels';
import { registerFileActions } from './actions';
import Panel from './Panel.vue';

beforeAll(() => {
  setActivePinia(createPinia());
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ items: [] }))));
  registerFileActions();
});
afterEach(() => { document.body.innerHTML = ''; });

async function mountPanel() {
  const app = createApp({ render: () => h(Panel, { i: 0 }) });
  app.mount(document.body.appendChild(document.createElement('div')));
  await nextTick();
  return app;
}

describe('the buttons beside the path', () => {
  it('go up a level and read the folder again, right after the back arrow', async () => {
    const app = await mountPanel();
    const row = [...document.querySelectorAll('.crumbs > [data-run]')].map((b) => (b as HTMLElement).dataset.run);
    expect(row.slice(0, 3)).toEqual(['back', 'up', 'refresh']);
    app.unmount();
  });

  it('take the panel to the folder above', async () => {
    const F = usePanels();
    expect(await F.go('/mnt/user/docs', 0)).toBe(true);
    const app = await mountPanel();
    document.querySelector<HTMLElement>('.crumbs > [data-run="up"]')!.click();
    await vi.waitFor(() => expect(F.T(0).path).toBe('/mnt/user'));
    app.unmount();
  });
});
