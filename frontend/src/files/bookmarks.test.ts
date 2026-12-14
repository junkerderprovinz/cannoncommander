// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia';
import { describe, expect, it, vi } from 'vitest';
import { winStack } from '@/core/windows';
import { useUser } from '@/stores/user';

const { toasts } = vi.hoisted(() => ({ toasts: [] as string[] }));
vi.mock('@/core/toast', () => ({ toast: (text: string) => toasts.push(text) }));

const { copyInternalLink, pinFolders, renameBookmark } = await import('./bookmarks');

it('copies the internal link on a page opened over plain http, where the browser has no clipboard api', async () => {
  let copied = '';
  Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true });
  Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
  document.execCommand = vi.fn(() => {
    copied = document.body.querySelector<HTMLTextAreaElement>(':scope > textarea')?.value ?? '';
    return true;
  });
  copyInternalLink('/mnt/user/Fotos 2026');
  await vi.waitFor(() => expect(toasts).toHaveLength(1));
  expect(copied).toBe(location.href.split('#')[0] + '#/mnt/user/Fotos%202026');
});

it('says nothing was copied when the browser refuses', async () => {
  toasts.length = 0;
  Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
  document.execCommand = vi.fn(() => false);
  copyInternalLink('/mnt/user');
  await new Promise((done) => setTimeout(done));
  expect(toasts).toEqual([]);
});

describe('folders dropped on the shortcuts', () => {
  const shortcut = (path: string) => ({ name: path.split('/').pop()!, path, g: 'IconFolder' });

  it('go in where they were dropped, each once, without the ones already there', () => {
    setActivePinia(createPinia());
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })));
    const user = useUser();
    user.bookmarks = [shortcut('/home/jdp/Musik'), shortcut('/home/jdp/Bilder')];
    toasts.length = 0;
    pinFolders(['/home/jdp/Bilder', '/home/jdp/Filme', '/home/jdp/Texte'], 1);
    expect(user.bookmarks.map((b) => b.path)).toEqual(['/home/jdp/Musik', '/home/jdp/Filme', '/home/jdp/Texte', '/home/jdp/Bilder']);
    expect(user.bookmarks[1]).toEqual(shortcut('/home/jdp/Filme'));
    expect(toasts).toEqual(['Verknüpfungen angelegt']);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('say so when every one is there already', () => {
    setActivePinia(createPinia());
    const user = useUser();
    user.bookmarks = [shortcut('/home/jdp/Bilder')];
    toasts.length = 0;
    pinFolders(['/home/jdp/Bilder'], 1);
    expect(user.bookmarks).toHaveLength(1);
    expect(toasts).toEqual(['Diese Verknüpfung gibt es schon']);
  });

  it('name a single one in the toast', () => {
    setActivePinia(createPinia());
    useUser().bookmarks = [];
    toasts.length = 0;
    pinFolders(['/home/jdp/Bilder'], 0);
    expect(toasts).toEqual(['Verknüpfung „Bilder“ angelegt']);
  });
});

describe('renaming a shortcut', () => {
  const shortcut = (path: string) => ({ name: path.split('/').pop()!, path, g: 'IconFolder' });
  const top = () => winStack.at(-1)!;
  const typed = (name: string) => { (top().props!.st as { name: string }).name = name; };
  const verb = () => top().foot.find((f) => f.primary)!;

  it('asks in a house window that says where the shortcut leads', () => {
    setActivePinia(createPinia());
    winStack.splice(0);
    const user = useUser();
    user.bookmarks = [shortcut('/home/jdp/Musik'), shortcut('/home/jdp/Bilder')];
    renameBookmark(user.bookmarks[0]!);
    expect(top()).toMatchObject({ house: 'name', props: { head: 'Neuer Name für die Verknüpfung', st: { name: 'Musik' } } });
    expect(top().props!.sub).toContain('/home/jdp/Musik');
  });

  it('keeps two shortcuts from sharing a name and saves the new one', () => {
    setActivePinia(createPinia());
    winStack.splice(0);
    const saved = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', saved);
    const user = useUser();
    user.bookmarks = [shortcut('/home/jdp/Musik'), shortcut('/home/jdp/Bilder')];
    renameBookmark(user.bookmarks[0]!);
    typed('Bilder');
    expect(verb().disabled).toBe(true);
    typed('Lieder');
    verb().run!(document.body);
    expect(user.bookmarks[0]!.name).toBe('Lieder');
    expect(saved).toHaveBeenCalled();
  });
});
