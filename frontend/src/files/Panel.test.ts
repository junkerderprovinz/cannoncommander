import { createPinia, setActivePinia } from 'pinia';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { t } from '@/i18n';
import { newTab, usePanels } from '@/stores/panels';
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

describe('the wheel over the files', () => {
  async function turn(view: string, wheel: WheelEventInit) {
    const F = usePanels();
    F.setView(F.T(0), view);
    const app = await mountPanel();
    const list = document.querySelector<HTMLElement>('.list')!;
    list.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ...wheel }));
    const left = list.scrollLeft;
    app.unmount();
    return left;
  }

  it('moves the list view sideways, the way its columns run', async () => {
    expect(await turn('list', { deltaY: 120 })).toBe(120);
  });

  it('leaves a sideways wheel and the other views to the browser', async () => {
    expect(await turn('list', { deltaX: 40, deltaY: 3 })).toBe(0);
    expect(await turn('details', { deltaY: 120 })).toBe(0);
  });
});

describe('the tabs of a panel', () => {
  // jsdom lays nothing out, so each tab is 80px wide and starts 90px after the one before it.
  const inBar = (el: HTMLElement) => !!el.parentElement?.matches('.ptabs');
  const slot = (el: HTMLElement) => [...el.parentElement!.children].indexOf(el);
  const layout: Record<string, (el: HTMLElement) => number> = {
    offsetLeft: (el) => (inBar(el) ? slot(el) * 90 : 0),
    offsetWidth: (el) => (inBar(el) ? 80 : 0),
    offsetTop: () => 0,
    offsetHeight: (el) => (inBar(el) ? 26 : 0),
  };
  const native = Object.fromEntries(Object.keys(layout).map((k) => [k, Object.getOwnPropertyDescriptor(HTMLElement.prototype, k)!]));
  beforeAll(() => {
    for (const [k, get] of Object.entries(layout)) Object.defineProperty(HTMLElement.prototype, k, { configurable: true, get() { return get(this); } });
  });
  afterAll(() => {
    for (const [k, d] of Object.entries(native)) Object.defineProperty(HTMLElement.prototype, k, d);
  });

  function point(target: EventTarget, type: string, x: number) {
    const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 5, button: 0 });
    Object.defineProperties(e, { pointerId: { value: 1 }, pointerType: { value: 'mouse' } });
    target.dispatchEvent(e);
  }
  const names = () => usePanels().P(0).tabs.map((tb) => tb.path);

  it('can be dragged into a new order, and the open tab stays the open one', async () => {
    const F = usePanels();
    Object.assign(F.P(0), { tabs: ['/mnt/a', '/mnt/b', '/mnt/c'].map(newTab), cur: 1 });
    const app = await mountPanel();
    const first = document.querySelector<HTMLElement>('.ptab[data-tab="0"]')!;
    point(first, 'pointerdown', 10);
    point(document, 'pointermove', 30);
    await nextTick();
    expect(first.classList).toContain('glim-drag-lift');
    point(document, 'pointermove', 200);
    await nextTick();
    point(document, 'pointerup', 200);
    first.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await nextTick();
    expect(names()).toEqual(['/mnt/b', '/mnt/c', '/mnt/a']);
    expect(F.T(0).path).toBe('/mnt/b');
    app.unmount();
  });

  it('stay where they were when the drag is called off with Escape', async () => {
    const F = usePanels();
    Object.assign(F.P(0), { tabs: ['/mnt/a', '/mnt/b', '/mnt/c'].map(newTab), cur: 0 });
    const app = await mountPanel();
    point(document.querySelector('.ptab[data-tab="0"]')!, 'pointerdown', 10);
    point(document, 'pointermove', 200);
    await nextTick();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    point(document, 'pointerup', 200);
    await nextTick();
    expect(names()).toEqual(['/mnt/a', '/mnt/b', '/mnt/c']);
    app.unmount();
  });
});

describe('an empty list', () => {
  it('says under a filter that found nothing where it looked', async () => {
    const F = usePanels();
    expect(await F.go('/mnt/user/fotos', 0)).toBe(true);
    Object.assign(F.T(0), { filter: 'urlaub', deep: false });
    const app = await mountPanel();
    await vi.waitFor(() => expect(document.querySelector('.glim-empty')).not.toBeNull());
    expect(document.querySelector('.glim-empty .glim-empty-hint')?.textContent).toBe(t('files.searchedHere'));
    Object.assign(F.T(0), { filter: '', deep: undefined });
    app.unmount();
  });
});
