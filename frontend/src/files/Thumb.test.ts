import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import type { Entry } from './entries';
import Thumb from './Thumb.vue';

const apps: ReturnType<typeof createApp>[] = [];
async function show(name: string) {
  const app = createApp({ render: () => h(Thumb, { k: { name, time: 5 } as Entry, folder: '/C/Bilder' }) });
  app.use(createPinia());
  const host = document.body.appendChild(document.createElement('div'));
  app.mount(host);
  apps.push(app);
  await nextTick();
  return host.querySelector('img')?.getAttribute('src') ?? '';
}

beforeEach(() => setActivePinia(createPinia()));
afterEach(() => {
  apps.splice(0).forEach((a) => a.unmount());
  document.body.innerHTML = '';
});

describe('a card picture', () => {
  it('shows a drawing as the drawing itself', async () => {
    const src = await show('logo.svg');
    expect(src).toContain('/fs/raw');
    expect(new URL(src, 'http://x').searchParams.get('path')).toBe('/C/Bilder/logo.svg');
  });

  it('asks the server for the picture of a photo', async () => {
    expect(await show('urlaub.jpg')).toContain('/fs/thumb');
  });
});
