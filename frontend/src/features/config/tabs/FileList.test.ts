import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import { addMessages, setLanguage } from '@/i18n';
import { useUser } from '@/stores/user';
import en from '../en.json';
import FileList from './FileList.vue';

let sent: { method: string; path: string; body: Record<string, unknown> }[] = [];
const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
async function server(url: string, init: RequestInit = {}) {
  const path = new URL(url, 'http://cc.test').pathname.replace('/api/v1', ''), method = init.method ?? 'GET';
  const body = init.body ? JSON.parse(String(init.body)) : {};
  if (method !== 'GET') sent.push({ method, path, body });
  if (path === '/admin/app') return json(200, { previews: { thumbs: true, video: false } });
  if (path === '/system') return json(200, { deployment: 'container', tools: { ffmpeg: { available: true, version: '7.1', path: '/usr/bin/ffmpeg' } } });
  return json(204);
}

beforeAll(() => {
  addMessages('config', { en });
  setLanguage('en');
});
beforeEach(() => {
  sent = [];
  setActivePinia(createPinia());
  vi.stubGlobal('fetch', vi.fn(server));
});

let app: ReturnType<typeof createApp> | undefined;
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = '';
});

const settle = async () => {
  for (let i = 0; i < 8; i++) {
    await new Promise((r) => setTimeout(r, 0));
    await nextTick();
  }
};
async function open(role = 'admin') {
  useUser().me = { name: 'anna', full: 'Anna', role };
  app = createApp(FileList);
  app.mount(document.body.appendChild(document.createElement('div')));
  await settle();
}
const flip = async (it: string) => {
  const el = document.querySelector<HTMLElement>(`[data-it="${it}"]`)!;
  (el.matches('[role="switch"]') ? el : el.querySelector<HTMLElement>('[role="switch"]')!).click();
  await settle();
};

describe('videos and pictures in the file list tab', () => {
  it('switches thumbnails and video playback, and names the ffmpeg doing the work', async () => {
    await open();
    await flip('videoPreview');
    expect(sent.at(-1)).toEqual({ method: 'PUT', path: '/admin/app', body: { previews: { video: true } } });
    await flip('thumbs');
    expect(sent.at(-1)).toEqual({ method: 'PUT', path: '/admin/app', body: { previews: { thumbs: false } } });
    expect(document.body.textContent).toContain('7.1, /usr/bin/ffmpeg');
  });

  it('is left to the admins', async () => {
    await open('user');
    expect(document.querySelector('[data-it="thumbs"]')).toBeNull();
  });
});
