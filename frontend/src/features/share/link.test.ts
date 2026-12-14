import { describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import WindowHost from '@/core/WindowHost.vue';
import { win, winStack } from '@/core/windows';
import { addMessages, setLanguage } from '@/i18n';
import de from './de.json';
import { DAY, now, setClock } from '@/core/format';
import { asFolder } from './basket';
import { newForm, readForm, removeLink, SLUG, slugFor } from './link';

setClock(() => Date.UTC(2026, 11, 14, 12));

describe('share links', () => {
  it('rolls addresses the server takes, with the name in them', () => {
    for (let i = 0; i < 50; i++) expect(slugFor('Mietvertrag Ü 2026.pdf')).toMatch(/^[a-z2-9]{4}-mietvertrag-u-2026$/);
    expect(SLUG.test(slugFor('...'))).toBe(true);
  });

  it('turns the form into the request, and stops at what the server would refuse, a short password not among it', () => {
    const f = newForm('urlaub', true);
    expect(readForm({ ...f, slug: 'Ab' })).toBeNull();
    expect(readForm({ ...f, exp: String(7 * 86400) })!.expires).toBe(new Date(now() + 7 * DAY).toISOString());
    expect(readForm({ ...f, pw: true, pass: 'kurz' })).toMatchObject({ password: 'kurz' });
    const req = readForm({ ...f, slug: 'Urlaub-2026', exp: '0', limit: '5', pw: true, pass: 'geheim123', uploads: true })!;
    expect(req).toEqual({ slug: 'urlaub-2026', expires: null, limit: 5, notify: false, password: 'geheim123', uploads: true });
    expect(readForm({ ...newForm('a.txt', false), uploads: true })).not.toHaveProperty('uploads');
  });

  it('sends the message for the visitors without the blanks around it, and only when there is one', () => {
    const f = newForm('urlaub', true);
    expect(readForm({ ...f, message: '  Viel Spaß mit den Fotos\n' })).toMatchObject({ message: 'Viel Spaß mit den Fotos' });
    expect(readForm({ ...f, message: '   ' })).not.toHaveProperty('message');
    expect(readForm({ ...f, message: 'x'.repeat(2001) })).toBeNull();
  });

  it('sends to another server only what its links know, and the target', () => {
    const f = { ...newForm('urlaub', true), exp: '21600', limit: '5', pw: true, pass: 'geheim123', uploads: true, notify: true, message: 'Hallo' };
    const castle = { id: 'c1', caps: { expiry: true, limit: true, password: true, expirySteps: [3600, 21600, 0] } };
    expect(readForm({ ...f, slug: 'x' }, castle)).toEqual({ target: 'c1', expires: new Date(now() + 6 * 3600 * 1000).toISOString(), limit: 5, password: 'geheim123' });
    const drive = { id: 'r1', caps: { expiry: false, limit: false, password: false } };
    expect(readForm(f, drive)).toEqual({ target: 'r1' });
    expect(readForm(f, { id: 'own', caps: drive.caps })).toMatchObject({ slug: f.slug, notify: true, uploads: true });
    expect(readForm(f, { id: 'own', caps: drive.caps })).not.toHaveProperty('target');
  });

  it('numbers the same name from two folders, as the other side sees them', () => {
    const shown = asFolder([
      { path: '/a/IMG.jpg', name: 'IMG.jpg', dir: false, size: 1 },
      { path: '/b/IMG.jpg', name: 'IMG.jpg', dir: false, size: 1 },
      { path: '/c/Urlaub', name: 'Urlaub', dir: true, size: 1 },
      { path: '/d/Urlaub', name: 'Urlaub', dir: true, size: 1 },
    ]).map((x) => x.shown);
    expect(shown).toEqual(['IMG.jpg', 'IMG (2).jpg', 'Urlaub', 'Urlaub (2)']);
  });

  it('removes a link from its window only on the second click', async () => {
    addMessages('share', { de });
    await setLanguage('de');
    vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
    const fetched = vi.fn(async (_url: RequestInfo | URL) => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetched);
    winStack.splice(0);
    const app = createApp({ render: () => h(WindowHost) });
    app.mount(document.body.appendChild(document.createElement('div')));
    const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.glim-window button')].find((b) => b.textContent?.trim() === label);
    win({ title: 'Link erstellt', body: '<p>link</p>', foot: [removeLink('s1')] });
    await nextTick();
    button('Link entfernen')!.click();
    await nextTick();
    expect(fetched).not.toHaveBeenCalled();
    expect(winStack).toHaveLength(1);
    button('Wirklich entfernen?')!.click();
    await nextTick();
    expect(fetched).toHaveBeenCalledOnce();
    expect(String(fetched.mock.calls[0]![0])).toContain('/shares/s1');
    expect(winStack).toHaveLength(0);
    app.unmount();
    vi.unstubAllGlobals();
  });
});
