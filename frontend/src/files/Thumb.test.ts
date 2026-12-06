import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { addTo } from '@/core/extend';
import type { Entry } from './entries';
import Thumb from './Thumb.vue';

const apps: ReturnType<typeof createApp>[] = [];
async function mount(k: Partial<Entry>) {
  const app = createApp({ render: () => h(Thumb, { k: { time: 5, ...k } as Entry, folder: '/C/Bilder' }) });
  app.use(createPinia());
  const host = document.body.appendChild(document.createElement('div'));
  app.mount(host);
  apps.push(app);
  await nextTick();
  return host;
}
const show = async (name: string) => (await mount({ name })).querySelector('img')?.getAttribute('src') ?? '';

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

describe('a card without a picture', () => {
  it('shows its symbol large on no tile of its own', async () => {
    const host = await mount({ name: 'Projekte', dir: true });
    expect(host.querySelector('.thumb')!.classList.contains('bare')).toBe(true);
  });

  it('asks for the system icon large enough for the card', async () => {
    const asked: number[] = [];
    const drop = addTo('entryIcons', (_k, _f, px) => { asked.push(px); return null; });
    await mount({ name: 'debian.iso' });
    drop();
    expect(Math.min(...asked)).toBeGreaterThanOrEqual(128);
  });

  it('keeps the tile behind a photo', async () => {
    const host = await mount({ name: 'urlaub.jpg' });
    expect(host.querySelector('.thumb')!.classList.contains('bare')).toBe(false);
  });
});
