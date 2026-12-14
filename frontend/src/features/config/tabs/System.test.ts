import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import { addMessages, setLanguage } from '@/i18n';
import { terminalOn } from '@/features/terminal/state';
import en from '../en.json';
import System from './System.vue';

let sent: { method: string; path: string; body: Record<string, unknown> }[] = [];
let deployment: 'container' | 'desktop';
const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
async function server(url: string, init: RequestInit = {}) {
  const path = new URL(url, 'http://cc.test').pathname.replace('/api/v1', ''), method = init.method ?? 'GET';
  const body = init.body ? JSON.parse(String(init.body)) : {};
  if (method !== 'GET') sent.push({ method, path, body });
  if (path === '/admin/app') return json(200, { logLevel: 'info', terminal: false });
  if (path === '/system') return json(200, { deployment, started: 0, tools: {} });
  return json(204);
}

beforeAll(() => {
  addMessages('config', { en });
  setLanguage('en');
});
beforeEach(() => {
  sent = [];
  deployment = 'container';
  terminalOn.value = false;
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
async function open() {
  app = createApp(System);
  app.mount(document.body.appendChild(document.createElement('div')));
  await settle();
}

describe('the terminal in the system tab', () => {
  it('is switched on for the server, and the terminal commands follow at once', async () => {
    await open();
    const el = document.querySelector<HTMLElement>('[data-it="terminal"]')!;
    (el.matches('[role="switch"]') ? el : el.querySelector<HTMLElement>('[role="switch"]')!).click();
    await settle();
    expect(sent.at(-1)).toEqual({ method: 'PUT', path: '/admin/app', body: { terminal: true } });
    expect(terminalOn.value).toBe(true);
  });

  it('on a computer of its own needs no switch', async () => {
    deployment = 'desktop';
    await open();
    expect(document.querySelector('[data-it="terminal"]')).toBeNull();
    expect(document.body.textContent).toContain("Your computer's terminal");
  });
});
