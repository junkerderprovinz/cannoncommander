import { createPinia, setActivePinia } from 'pinia';
import { beforeAll, describe, expect, it } from 'vitest';
import { type Component, createApp, nextTick } from 'vue';
import { winStack } from '@/core/windows';
import { addMessages, setLanguage } from '@/i18n';
import de from './de.json';
import en from './en.json';
import { incomingWindow } from './index';

beforeAll(() => {
  setLanguage('de');
  addMessages('incoming', { de, en });
  setActivePinia(createPinia());
});

async function body() {
  const w = winStack.at(-1)!, host = document.body.appendChild(document.createElement('div'));
  createApp(w.body as Component, w.props).mount(host);
  await nextTick();
  return host;
}

describe('files shared from another app', () => {
  it('ask where they go on the way from the phone to the folder', async () => {
    incomingWindow([new File(['a'], 'Foto.jpg'), new File(['bb'], 'Notiz.txt')], '/mnt/user/Fotos');
    expect(winStack.at(-1)!.house).toBe('route');
    const el = await body();
    expect(el.querySelector('.house-head')!.textContent).toBe('2 Dateien hochladen?');
    expect([...el.querySelectorAll('figcaption')].map((f) => f.textContent)).toEqual(['Geteilt', 'Fotos']);
    expect(el.querySelector('#ci-target')).not.toBeNull();
  });

  it('name a single file in the question', async () => {
    incomingWindow([new File(['a'], 'Foto.jpg')], '/mnt/user/Fotos');
    const el = await body();
    expect(el.querySelector('.house-head')!.textContent).toBe('Foto.jpg hochladen?');
  });
});
