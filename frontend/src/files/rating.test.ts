import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { api, toItem } from '@/api/client';
import { menu, type MenuItem } from '@/core/menu';
import * as toasts from '@/core/toast';
import { setLanguage } from '@/i18n';
import { useListing } from '@/stores/listing';
import { usePanels } from '@/stores/panels';
import { Columns } from './columns';
import { type Entry, toEntry } from './entries';
import ListItem from './ListItem.vue';
import { rowMenu } from './menus';

vi.mock('@/core/menu', () => ({ menu: vi.fn() }));

const HERE = '/mnt/user/musik';
const ZIP = HERE + '/alben.zip::/cd1';
const entry = (name: string, rating?: number): Entry => ({
  ...toEntry(toItem({ name, dir: false, size: 3000, mtime: '2026-11-08T10:00:00Z', mode: '644' })),
  ...(rating ? { meta: { rating } } : {}),
});

let app: ReturnType<typeof createApp> | undefined;
const mount = (k: Entry, view = 'details', path = HERE) => {
  app = createApp({ render: () => h(ListItem, { k, idx: 0, view, path, marked: false, cursor: false }) });
  app.mount(document.body.appendChild(document.createElement('div')));
};
const stars = () => [...document.querySelectorAll<HTMLButtonElement>('.row .stars button')];
const fills = () => [...document.querySelectorAll('.row .stars > *')].map((s) => s.className);

// A star of the cell drawn 20 pixels wide from x 100, pointed at or clicked with the mouse at x.
function at(star: HTMLElement, x: number, type = 'click') {
  vi.spyOn(star, 'getBoundingClientRect').mockReturnValue({ left: 100, right: 120, width: 20, top: 0, bottom: 20, height: 20, x: 100, y: 0, toJSON: () => ({}) });
  star.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, detail: type === 'click' ? 1 : 0 }));
}

beforeEach(() => {
  setLanguage('de');
  setActivePinia(createPinia());
  Columns.put(HERE, { columns: ['name', 'rating'] });
  Columns.put(ZIP, { columns: ['name', 'rating'] });
  vi.spyOn(api, 'fsRating').mockImplementation(async (paths) => ({ rated: paths, failed: [] }));
  vi.spyOn(api, 'fsMeta').mockResolvedValue({});
});
afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.innerHTML = '';
  Columns.reset();
  vi.restoreAllMocks();
});

describe('the rating cell', () => {
  it('gives a song three stars for a click on the third', async () => {
    mount(entry('Here with Me.mp3', 1));
    expect(stars()).toHaveLength(5);
    stars()[2]!.click();
    expect(api.fsRating).toHaveBeenCalledWith([HERE + '/Here with Me.mp3'], 3);
  });

  it('takes the rating away for a click on the star it already has', () => {
    mount(entry('Here with Me.mp3', 2));
    stars()[1]!.click();
    expect(api.fsRating).toHaveBeenCalledWith([HERE + '/Here with Me.mp3'], 0);
  });

  it('rates an unrated photo too', () => {
    mount(entry('IMG_0101.JPG'));
    expect(stars().map((s) => s.textContent)).toEqual(['☆', '☆', '☆', '☆', '☆']);
    stars()[4]!.click();
    expect(api.fsRating).toHaveBeenCalledWith([HERE + '/IMG_0101.JPG'], 5);
  });

  it('leaves the click to the row for a file that holds no rating', () => {
    mount(entry('Here with Me.wav', 4));
    expect(stars()).toHaveLength(0);
    expect(document.querySelector('.row')!.textContent).toContain('★★★★☆');
  });

  it('offers no stars for a song inside an archive', () => {
    mount(entry('Here with Me.mp3', 4), 'details', ZIP);
    expect(stars()).toHaveLength(0);
    expect(document.querySelector('.row')!.textContent).toContain('★★★★☆');
  });

  it('says where the rated copy lies when the song may be damaged', async () => {
    const toast = vi.spyOn(toasts, 'toast').mockImplementation(() => {});
    vi.mocked(api.fsRating).mockResolvedValue({ rated: [], failed: [{ path: HERE + '/Lied.mp3', code: 'mayBeDamaged', detail: 'damaged', params: { copy: HERE + '/Lied (1).mp3' } }] });
    mount(entry('Lied.mp3', 1));
    stars()[2]!.click();
    await vi.waitFor(() => expect(toast).toHaveBeenCalled());
    const [text, kind] = toast.mock.calls[0]!;
    expect(text).toContain('Lied.mp3');
    expect(text).toContain(HERE + '/Lied (1).mp3');
    expect(kind).toBe('fault');
  });

  it('shows the new rating once the server has written it', async () => {
    vi.mocked(api.fsMeta).mockResolvedValue({ [HERE + '/Here with Me.mp3']: { rating: 4 } });
    useListing().meta.set(HERE + '/Here with Me.mp3', { rating: 1, title: 'Here with Me' });
    mount(entry('Here with Me.mp3', 1));
    stars()[3]!.click();
    await vi.waitFor(() => expect(useListing().meta.get(HERE + '/Here with Me.mp3')).toEqual({ rating: 4, title: 'Here with Me' }));
    expect(api.fsMeta).toHaveBeenCalledWith([HERE + '/Here with Me.mp3'], ['rating']);
  });

  it('forgets a rating the server took away', async () => {
    useListing().meta.set(HERE + '/Here with Me.mp3', { rating: 2, title: 'Here with Me' });
    mount(entry('Here with Me.mp3', 2));
    stars()[1]!.click();
    await vi.waitFor(() => expect(useListing().meta.get(HERE + '/Here with Me.mp3')).toEqual({ title: 'Here with Me' }));
  });

  it('gives a song half a star for a click on the left half of a star', () => {
    mount(entry('Here with Me.mp3', 1));
    at(stars()[3]!, 104);
    expect(api.fsRating).toHaveBeenCalledWith([HERE + '/Here with Me.mp3'], 3.5);
    at(stars()[3]!, 116);
    expect(api.fsRating).toHaveBeenLastCalledWith([HERE + '/Here with Me.mp3'], 4);
  });

  it('gives a photo the whole star for a click on either half', () => {
    mount(entry('IMG_0101.JPG'));
    at(stars()[3]!, 104);
    expect(api.fsRating).toHaveBeenCalledWith([HERE + '/IMG_0101.JPG'], 4);
  });

  it('takes the rating away for a click on the half star a song already has', () => {
    mount(entry('Here with Me.mp3', 2.5));
    at(stars()[2]!, 104);
    expect(api.fsRating).toHaveBeenCalledWith([HERE + '/Here with Me.mp3'], 0);
  });

  it('gives the whole star from the keyboard', () => {
    mount(entry('Here with Me.mp3', 1));
    vi.spyOn(stars()[3]!, 'getBoundingClientRect').mockReturnValue({ left: 100, right: 120, width: 20, top: 0, bottom: 20, height: 20, x: 100, y: 0, toJSON: () => ({}) });
    stars()[3]!.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 0, detail: 0 }));
    expect(api.fsRating).toHaveBeenCalledWith([HERE + '/Here with Me.mp3'], 4);
  });

  it('fills half a star and says the half in the language of the interface', () => {
    mount(entry('Here with Me.mp3', 3.5));
    expect(fills()).toEqual(['on', 'on', 'on', 'half', '']);
    expect(document.querySelector('.row .stars')!.getAttribute('aria-label')).toBe('3,5 Sterne');
    app!.unmount();
    setLanguage('en');
    mount(entry('Here with Me.mp3', 3.5));
    expect(document.querySelector('.row .stars')!.getAttribute('aria-label')).toBe('3.5 stars');
  });

  it('shows half a star on a file it can not rate', () => {
    mount(entry('Here with Me.wav', 2.5));
    expect(stars()).toHaveLength(0);
    expect(fills()).toEqual(['on', 'on', 'half', '', '']);
  });

  it('lights the stars a click would give while the pointer is over them', () => {
    mount(entry('Here with Me.mp3', 1));
    at(stars()[2]!, 103, 'pointermove');
    return nextTick().then(() => expect(fills()).toEqual(['on', 'on', 'half', '', '']));
  });

  it('says that a photo takes whole stars only', async () => {
    const toast = vi.spyOn(toasts, 'toast').mockImplementation(() => {});
    vi.mocked(api.fsRating).mockResolvedValue({ rated: [], failed: [{ path: HERE + '/Bild.jpg', code: 'wholeStars', detail: 'a photo takes whole stars only' }] });
    mount(entry('Lied.mp3', 1));
    stars()[2]!.click();
    await vi.waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[0]![0]).toContain('ganze Sterne');
  });

  it('says which files kept their old rating and why', async () => {
    const toast = vi.spyOn(toasts, 'toast').mockImplementation(() => {});
    vi.mocked(api.fsRating).mockResolvedValue({ rated: [], failed: [{ path: HERE + '/Lied.ogg', code: 'oggCover', detail: 'ffmpeg can not keep the cover of an Ogg song' }] });
    mount(entry('Lied.ogg', 1));
    stars()[2]!.click();
    await vi.waitFor(() => expect(toast).toHaveBeenCalled());
    const [text, kind] = toast.mock.calls[0]!;
    expect(text).toContain('Lied.ogg');
    expect(text).toContain('Cover');
    expect(kind).toBe('warn');
  });
});

describe('the row menu', () => {
  const rating = () => (vi.mocked(menu).mock.calls.at(-1)![2] as (string | MenuItem)[]).find((it): it is MenuItem => typeof it === 'object' && it.id === 'rating');

  beforeEach(() => {
    vi.mocked(menu).mockClear();
    usePanels().T().path = HERE;
  });

  it('gives every selected song and photo the stars picked, and leaves other files out', async () => {
    vi.spyOn(usePanels(), 'sel').mockReturnValue([entry('Lied.flac'), entry('notes.txt'), entry('Cover.jpg', 2)]);
    rowMenu(10, 20);
    const sub = rating()!.sub as MenuItem[];
    expect(sub.map((it) => (typeof it === 'object' ? it.label : it))).toEqual(['1 Stern', '2 Sterne', '3 Sterne', '4 Sterne', '5 Sterne', '-', 'Entfernen']);
    sub[3]!.run!();
    expect(api.fsRating).toHaveBeenCalledWith([HERE + '/Lied.flac', HERE + '/Cover.jpg'], 4);
    sub[6]!.run!();
    expect(api.fsRating).toHaveBeenLastCalledWith([HERE + '/Lied.flac', HERE + '/Cover.jpg'], 0);
    await nextTick();
  });

  it('offers half stars when every selected file is a song', () => {
    vi.spyOn(usePanels(), 'sel').mockReturnValue([entry('Lied.flac'), entry('Lied.mp3', 2)]);
    rowMenu(10, 20);
    const sub = rating()!.sub as MenuItem[];
    expect(sub.map((it) => (typeof it === 'object' ? it.label : it))).toEqual([
      '0,5 Sterne', '1 Stern', '1,5 Sterne', '2 Sterne', '2,5 Sterne', '3 Sterne', '3,5 Sterne', '4 Sterne', '4,5 Sterne', '5 Sterne', '-', 'Entfernen',
    ]);
    sub[8]!.run!();
    expect(api.fsRating).toHaveBeenCalledWith([HERE + '/Lied.flac', HERE + '/Lied.mp3'], 4.5);
  });

  it('marks the half stars a single song has', () => {
    vi.spyOn(usePanels(), 'sel').mockReturnValue([entry('Lied.mp3', 3.5)]);
    rowMenu(10, 20);
    expect((rating()!.sub as MenuItem[]).map((it) => typeof it === 'object' && !!it.checked?.()).indexOf(true)).toBe(6);
  });

  it('marks the rating a single file has', () => {
    vi.spyOn(usePanels(), 'sel').mockReturnValue([entry('Cover.jpg', 3)]);
    rowMenu(10, 20);
    expect((rating()!.sub as MenuItem[]).map((it) => typeof it === 'object' && !!it.checked?.())).toEqual([false, false, true, false, false, false, false]);
  });

  it('has no Bewertung for songs inside an archive', () => {
    usePanels().T().path = ZIP;
    vi.spyOn(usePanels(), 'sel').mockReturnValue([entry('Lied.mp3', 3)]);
    rowMenu(10, 20);
    expect(rating()).toBeUndefined();
  });

  it('has no Bewertung for files that hold no rating', () => {
    vi.spyOn(usePanels(), 'sel').mockReturnValue([entry('notes.txt'), entry('Lied.wav')]);
    rowMenu(10, 20);
    expect(rating()).toBeUndefined();
  });
});
