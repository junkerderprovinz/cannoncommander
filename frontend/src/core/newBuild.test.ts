import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emit } from '@/api/sse';
import { go } from '@/core/views';
import { win, winStack } from '@/core/windows';
import * as leave from '@/signin/leave';
import { followBuild } from './newBuild';

const page = (script: string) => `<!doctype html><script type="module" crossorigin src="${script}"></script><div id="root"></div>`;
const served = (html: string) => vi.stubGlobal('fetch', vi.fn(async () => new Response(html)));
const settled = () => vi.waitFor(() => expect(fetch).toHaveBeenCalled()).then(() => new Promise((r) => setTimeout(r)));

describe('a new build on the server', () => {
  let reload: ReturnType<typeof vi.spyOn>, stop: () => void, busy = false;
  beforeEach(() => {
    sessionStorage.clear();
    document.head.innerHTML = '<script type="module" src="/assets/app-old.js"></script>';
    reload = vi.spyOn(leave, 'reload').mockImplementation(() => {});
    busy = false;
  });
  afterEach(() => {
    stop();
    winStack.splice(0);
    go('files');
    document.head.innerHTML = '';
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const reloaded = () => vi.waitFor(() => expect(reload).toHaveBeenCalledOnce(), { timeout: 3000 });
  const start = () => { stop = followBuild(() => busy); };

  it('loads the page again once the connection is back', async () => {
    served(page('/assets/app-old.js'));
    start();
    await settled();
    expect(reload).not.toHaveBeenCalled();
    served(page('/assets/app-new.js'));
    emit({ type: 'resync' });
    await settled();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('is noticed by a page the browser restored from its cache', async () => {
    served(page('/assets/app-new.js'));
    start();
    await settled();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('waits for open windows', async () => {
    const w = win({ title: 'Editor', body: '' });
    served(page('/assets/app-new.js'));
    start();
    await settled();
    expect(reload).not.toHaveBeenCalled();
    w.close();
    await reloaded();
  });

  it('waits while the settings are open', async () => {
    go('settings');
    served(page('/assets/app-new.js'));
    start();
    await settled();
    expect(reload).not.toHaveBeenCalled();
    go('files');
    await reloaded();
  });

  it('waits while someone types, also when the field goes away with the focus', async () => {
    const field = document.body.appendChild(document.createElement('input'));
    field.focus();
    served(page('/assets/app-new.js'));
    start();
    await settled();
    expect(reload).not.toHaveBeenCalled();
    field.remove();
    await reloaded();
  });

  it('waits for what only this tab holds', async () => {
    busy = true;
    served(page('/assets/app-new.js'));
    start();
    await settled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads only once for the same build, even when a cache still answers with the old page', async () => {
    served(page('/assets/app-new.js'));
    start();
    await settled();
    stop();
    start();
    await settled();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('ignores an answer that is not the app, such as the sign in of a proxy', async () => {
    served('<html><script src="/login.js"></script></html>');
    start();
    await settled();
    expect(reload).not.toHaveBeenCalled();
  });
});
