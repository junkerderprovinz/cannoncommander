import { createApp, h, ref, withDirectives } from 'vue';
import { describe, expect, it, vi } from 'vitest';

const stop = vi.fn();
const watched: HTMLElement[] = [];
vi.mock('@glimstone/core', async (real) => ({
  ...(await real<object>()),
  watchButtonRowFit: (row: HTMLElement) => { watched.push(row); return stop; },
}));
const { vButtonRow } = await import('./buttonRow');

describe('a button row of the app', () => {
  it('keeps its buttons on one line as GlimStone does, and lets go when it leaves', async () => {
    const on = ref(true);
    const app = createApp({ render: () => (on.value ? withDirectives(h('div', { class: 'a-foot' }), [[vButtonRow]]) : null) });
    app.mount(document.body.appendChild(document.createElement('div')));
    const row = document.querySelector<HTMLElement>('.a-foot')!;
    expect(row.classList.contains('glim-button-row')).toBe(true);
    expect(watched).toEqual([row]);
    on.value = false;
    await Promise.resolve();
    expect(stop).toHaveBeenCalledOnce();
    app.unmount();
  });
});
