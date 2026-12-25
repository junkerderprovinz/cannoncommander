import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import type { Remote } from '@/api/admin';
import { addMessages, setLanguage } from '@/i18n';
import en from '../en.json';
import RemoteWin from './RemoteWin.vue';

// The catalog is kept for the whole page once it loaded, so a catalog that fails needs a module of its own.
vi.mock('../remotes', async (original) => ({
  ...(await original<typeof import('../remotes')>()),
  loadCatalog: () => Promise.reject(new Error('rclone: connection refused')),
}));

const remote: Remote = { name: 'nextcloud', type: 'webdav', path: '', mount: '/remotes/nextcloud', label: '', mounted: true, mountOnStart: true, params: {} };

beforeAll(() => {
  addMessages('config', { en });
  setLanguage('en');
});

let app: ReturnType<typeof createApp> | undefined;
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = '';
});

describe('a remote window while rclone does not answer', () => {
  it('shows what rclone said as a red notice under the empty state', async () => {
    app = createApp({ render: () => h(RemoteWin, { remote, all: [remote] }) });
    app.mount(document.body.appendChild(document.createElement('div')));
    await vi.waitFor(() => expect(document.querySelector('.glim-empty')).not.toBeNull());
    await nextTick();
    expect(document.querySelector('.glim-empty')?.textContent).toContain(en.remotes.noCatalog);
    expect(document.querySelector('[data-glim="Notice"].glim-notice--fail')?.textContent).toBe('rclone: connection refused');
  });
});
