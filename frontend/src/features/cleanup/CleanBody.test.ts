import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { type App, createApp, h, reactive } from 'vue';
import { loadFeatures } from '@/features';
import { setLanguage } from '@/i18n';
import CleanBody, { type CleanState } from './CleanBody.vue';

let app: App | undefined;

beforeAll(() => {
  setLanguage('de');
  setActivePinia(createPinia());
  loadFeatures();
});
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = '';
});

describe('a folder with nothing to clean up', () => {
  it('says how many objects it looked through', () => {
    const st = reactive<CleanState>({ path: '/mnt/user/Fotos', root: '/mnt/user/Fotos', scan: { path: '/mnt/user/Fotos', scanned: 12, groups: {} }, missing: false, picked: new Set() });
    app = createApp({ render: () => h(CleanBody, { st }) });
    const el = document.body.appendChild(document.createElement('div'));
    app.mount(el);
    expect(el.querySelector('.glim-empty .glim-empty-hint')?.textContent).toBe('12 Objekte durchsucht');
  });
});
