import { componentText } from '@glimstone/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import type { Profile } from '@/api/tools';
import ProfilesBody from './ProfilesBody.vue';

const profile = { id: 'p1', name: 'Fotos', dual: true, panels: [], columns: [] } as unknown as Profile;
let app: ReturnType<typeof createApp> | undefined;
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = '';
});

describe('the saved layouts', () => {
  it('delete one only on a second press', async () => {
    const drop = vi.fn();
    app = createApp({ render: () => h(ProfilesBody, { st: { list: [profile], name: '' }, load: () => {}, drop }) });
    app.mount(document.body.appendChild(document.createElement('div')));
    const button = () => document.querySelector<HTMLButtonElement>('[data-pdel="p1"] button')!;
    button().click();
    await nextTick();
    expect(drop).not.toHaveBeenCalled();
    expect(button().textContent).toContain(componentText('de').confirmButton.delete);
    button().click();
    await nextTick();
    expect(drop).toHaveBeenCalledWith(profile);
  });
});
