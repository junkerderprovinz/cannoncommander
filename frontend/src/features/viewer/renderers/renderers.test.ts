import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { addMessages, setLanguage } from '@/i18n';
import de from '../de.json';
import en from '../en.json';
import Stage from '../Stage.vue';
import { font } from '../../../../../testing/generate/font.mjs';
import { office } from '../../../../../testing/generate/formats.mjs';
import { odf, pptShow, wordDoc, xlsBook } from '../../../../../testing/generate/legacy.mjs';

beforeAll(() => {
  addMessages('viewer', { de, en });
  setLanguage('en');
});

let app: ReturnType<typeof createApp> | undefined;
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

// Serves each route of the file API from a table: a response, or a status alone.
function serve(routes: Record<string, BodyInit | number>) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const route = new URL(url, 'http://cc').pathname.replace(/^.*\/api\/v1/, '');
    const got = routes[route] ?? 404;
    return typeof got === 'number' ? new Response('{}', { status: got }) : new Response(got);
  }));
}

async function show(name: string, compact = false, more: object = {}) {
  app = createApp({ render: () => h(Stage, { n: { name, size: 10, time: 1, ...more }, folder: '/mnt/user/docs', sibs: [], compact }) });
  app.mount(document.body.appendChild(document.createElement('div')));
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 0));
    await nextTick();
  }
}

describe('web pages and links to them', () => {
  const link = (target: string) => ({ shortcut: { kind: 'url', target } });

  it('draws an HTML file as a page that runs no script', async () => {
    serve({});
    await show('seite.html');
    const frame = document.querySelector('iframe')!;
    expect(frame.getAttribute('src')).toContain('/fs/raw?path=%2Fmnt%2Fuser%2Fdocs%2Fseite.html');
    expect(frame.getAttribute('sandbox')).toBe('');
  });

  it('plays the video of the page a link leads to', async () => {
    serve({ '/tools/webpage': JSON.stringify({ url: 'https://youtu.be/dQw4w9WgXcQ', title: 'Sonnenaufgang', site: 'YouTube', player: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ' }) });
    await show('Sonnenaufgang.url', true, link('https://youtu.be/dQw4w9WgXcQ'));
    const frame = document.querySelector('iframe')!;
    expect(frame.getAttribute('src')).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    expect(frame.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin');
    expect(document.body.textContent).toContain('Sonnenaufgang');
  });

  it('keeps the line under a video to its title and address', async () => {
    serve({ '/tools/webpage': JSON.stringify({ url: 'https://video.example/7', title: 'Sonnenaufgang', site: 'Beispielvideo', description: 'Zwei Minuten über dem Tal.', player: 'https://video.example/embed/7' }) });
    await show('Sonnenaufgang.url', false, link('https://video.example/7'));
    expect(document.body.textContent).not.toContain('Zwei Minuten über dem Tal.');
    expect(document.querySelector('button')).toBeNull();
  });

  it('opens the page from its address', async () => {
    const opened = vi.spyOn(window, 'open').mockReturnValue(null);
    serve({ '/tools/webpage': JSON.stringify({ url: 'https://wetter.example/heute', title: 'Das Wetter' }) });
    await show('Wetter.url', false, link('https://wetter.example/heute'));
    const a = document.querySelector<HTMLAnchorElement>('a.cv-web-url')!;
    expect(a.getAttribute('href')).toBe('https://wetter.example/heute');
    a.click();
    expect(opened).toHaveBeenCalledWith('https://wetter.example/heute', '_blank', 'noopener');
    opened.mockRestore();
  });

  it('shows the title and picture of a page without a video', async () => {
    serve({ '/tools/webpage': JSON.stringify({ url: 'https://wetter.example/', title: 'Das Wetter', description: 'Sonne am Nachmittag.', image: 'data:image/png;base64,iVBORw==' }) });
    await show('Wetter.url', false, link('https://wetter.example/'));
    expect(document.querySelector('iframe')).toBeNull();
    expect(document.querySelector('img')!.getAttribute('src')).toBe('data:image/png;base64,iVBORw==');
    expect(document.body.textContent).toContain('Sonne am Nachmittag.');
  });

  it('reads the address from the file where the listing does not name it', async () => {
    serve({
      '/fs/text': JSON.stringify({ path: '/mnt/user/docs/Clip.url', size: 60, mtime: '', encoding: 'utf-8', text: '[InternetShortcut]\r\nURL=https://vimeo.com/76979871\r\n' }),
      '/tools/webpage': JSON.stringify({ url: 'https://vimeo.com/76979871', title: 'Clip', player: 'https://player.vimeo.com/video/76979871' }),
    });
    await show('Clip.url', true);
    const asked = vi.mocked(fetch).mock.calls.map(([u]) => new URL(String(u), 'http://cc').searchParams.get('url'));
    expect(asked).toContain('https://vimeo.com/76979871');
    expect(document.querySelector('iframe')!.getAttribute('src')).toBe('https://player.vimeo.com/video/76979871');
  });

  it('reads the address of a Mac link file', async () => {
    serve({
      '/fs/text': JSON.stringify({ path: '/mnt/user/docs/Clip.webloc', size: 200, mtime: '', encoding: 'utf-8',
        text: '<?xml version="1.0"?><plist version="1.0"><dict><key>URL</key><string>https://wetter.example/heute</string></dict></plist>' }),
      '/tools/webpage': 502,
    });
    await show('Clip.webloc');
    expect(document.body.textContent).toContain('https://wetter.example/heute');
  });

  it('shows a link file without a web address as its text', async () => {
    serve({ '/fs/text': JSON.stringify({ path: '/mnt/user/docs/Start.desktop', size: 40, mtime: '', encoding: 'utf-8', text: '[Desktop Entry]\nType=Application\nExec=gedit' }) });
    await show('Start.desktop');
    expect(document.querySelector('iframe')).toBeNull();
    expect(document.body.textContent).toContain('Exec=gedit');
  });

  it('still names the address when the page cannot be loaded', async () => {
    serve({ '/tools/webpage': 502 });
    await show('Wetter.url', false, link('https://wetter.example/heute'));
    expect(document.body.textContent).toContain('wetter.example');
  });
});

describe('files the server draws', () => {
  it('shows a short note for a design file without any picture', async () => {
    serve({});
    await show('flyer.indd');
    expect(document.body.textContent).toContain(en.design.none);
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('shows a short note for an office file nothing can draw', async () => {
    serve({});
    await show('notizen.one');
    expect(document.body.textContent).toContain(en.office.none);
  });

  it('keeps an XPS the server cannot draw out of the browser', async () => {
    serve({});
    await show('plan.xps');
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('hands a PDF the server cannot draw to the browser', async () => {
    serve({});
    await show('steuer.pdf');
    expect(document.querySelector('iframe')).not.toBeNull();
  });
});

describe('mails', () => {
  const eml = [
    'From: Anna <anna@example.org>',
    'To: Bert <bert@example.org>',
    'Subject: Fotos vom Ausflug',
    'Date: Tue, 03 Nov 2026 09:15:00 +0100',
    'Content-Type: text/html; charset=utf-8',
    '',
    '<p>Hallo Bert</p><img src="https://tracker.example.org/pixel.gif"><script>alert(1)</script>',
  ].join('\r\n');

  it('shows the headers above the body', async () => {
    serve({ '/fs/raw': eml });
    await show('ausflug.eml');
    const text = document.body.textContent!;
    expect(text).toContain('Fotos vom Ausflug');
    expect(text).toContain('Anna <anna@example.org>');
    expect(text).toContain(en.mail.to);
    expect(text).toContain('Hallo Bert');
  });

  it('loads nothing from the web and runs no script', async () => {
    serve({ '/fs/raw': eml });
    await show('ausflug.eml');
    expect(document.querySelector('img')).toBeNull();
    expect(document.querySelector('script')).toBeNull();
  });

  it('shows the plain text of a mail without HTML', async () => {
    serve({ '/fs/raw': 'Subject: Kurz\r\n\r\nErste Zeile\r\nZweite Zeile' });
    await show('kurz.eml', true);
    expect(document.querySelector('.mail-text')?.textContent).toBe('Erste Zeile\r\nZweite Zeile');
  });
});

const bytes = (layout: { length: number; chunks: { offset: number; buf: Uint8Array }[] }) => {
  const out = new Uint8Array(layout.length);
  for (const c of layout.chunks) out.set(c.buf, c.offset);
  return out;
};
const T = Date.UTC(2026, 9, 1);

describe('office files the viewer reads itself', () => {
  it('shows the text of an OpenDocument text', async () => {
    serve({ '/fs/raw': odf('text', '<text:h text:outline-level="1">Mietvertrag</text:h><text:p>Zwischen Anna und Bert</text:p>') as BodyInit });
    await show('vertrag.odt');
    expect(document.querySelector('.cv-paper h1')?.textContent).toBe('Mietvertrag');
  });

  it('shows the cells of an OpenDocument spreadsheet', async () => {
    serve({ '/fs/raw': odf('spreadsheet', '<table:table table:name="Haushalt"><table:table-row><table:table-cell office:value-type="string"><text:p>Strom</text:p></table:table-cell></table:table-row></table:table>') as BodyInit });
    await show('haushalt.ods');
    expect(document.querySelector('.cv-sheet td[data-rc="0,0"]')?.textContent).toBe('Strom');
  });

  it('shows the slides of an OpenDocument presentation', async () => {
    serve({ '/fs/raw': odf('presentation', '<draw:page><draw:frame presentation:class="title"><draw:text-box><text:p>Rückblick</text:p></draw:text-box></draw:frame></draw:page>') as BodyInit });
    await show('rueckblick.odp');
    expect(document.querySelector('.cv-slide h2')?.textContent).toBe('Rückblick');
  });

  it('shows every slide in the preview, one below the other', async () => {
    const slide = (title: string) => `<draw:page><draw:frame presentation:class="title"><draw:text-box><text:p>${title}</text:p></draw:text-box></draw:frame></draw:page>`;
    serve({ '/fs/raw': odf('presentation', slide('Rückblick') + slide('Ausblick')) as BodyInit });
    await show('rueckblick.odp', true);
    expect([...document.querySelectorAll('.cv-slide h2')].map((t) => t.textContent)).toEqual(['Rückblick', 'Ausblick']);
  });

  // mammoth reads Word files in the browser only, so the Word templates have no test here.
  it('shows Excel macro files and PowerPoint shows like their plain kin', async () => {
    const lines = ['Erste Zeile'];
    serve({ '/fs/raw': bytes(office('xlsx', { title: 'Makros', lines, rows: [['Wert', 3]], time: T, size: 0 })) as BodyInit });
    await show('rechner.xlsm');
    expect(document.querySelector('.cv-sheet td[data-rc="0,0"]')?.textContent).toBe('Wert');
    app!.unmount();
    serve({ '/fs/raw': bytes(office('pptx', { title: 'Schau', lines, time: T, size: 0 })) as BodyInit });
    await show('vortrag.ppsx');
    expect(document.querySelector('.cv-slide h2')?.textContent).toBe('Schau');
  });
});

describe('the Office formats before 2007', () => {
  it('shows the text of an RTF file', async () => {
    serve({ '/fs/raw': '{\\rtf1\\ansi {\\b Hallo} Welt\\par}' });
    await show('notiz.rtf');
    expect(document.querySelector('.cv-paper b')?.textContent).toBe('Hallo');
  });

  it('shows the paragraphs of a Word 97 document', async () => {
    serve({ '/fs/raw': wordDoc([{ text: 'Mietvertrag\rZwischen Anna und Bert\r' }]) as BodyInit });
    await show('vertrag.doc');
    expect([...document.querySelectorAll('.cv-paper p')].map((p) => p.textContent)).toEqual(['Mietvertrag', 'Zwischen Anna und Bert']);
  });

  it('shows the cells of an Excel 97 workbook', async () => {
    serve({ '/fs/raw': xlsBook([{ name: 'Haushalt', rows: [['Strom', 840]] }]) as BodyInit });
    await show('haushalt.xls');
    expect(document.querySelector('.cv-sheet td[data-rc="0,0"]')?.textContent).toBe('Strom');
  });

  it('shows the slides of a PowerPoint 97 show', async () => {
    serve({ '/fs/raw': pptShow([{ title: 'Rückblick', lines: ['Umsatz'] }]) as BodyInit });
    await show('rueckblick.pps');
    expect(document.querySelector('.cv-slide h2')?.textContent).toBe('Rückblick');
  });
});

describe('a file that changes on disk', () => {
  async function settle() {
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 0));
      await nextTick();
    }
  }

  async function showChanging(name: string) {
    const n = ref({ name, size: 10, time: 1 });
    app = createApp({ render: () => h(Stage, { n: n.value, folder: '/mnt/user/docs', sibs: [], compact: true }) });
    app.mount(document.body.appendChild(document.createElement('div')));
    await settle();
    return async () => { n.value = { ...n.value, time: 2 }; await settle(); };
  }

  it('shows the new picture once the file is replaced', async () => {
    serve({});
    const replace = await showChanging('urlaub.jpg');
    const before = document.querySelector('img')!.getAttribute('src');
    await replace();
    expect(document.querySelector('img')!.getAttribute('src')).not.toBe(before);
  });

  it('shows the new page once an HTML file is saved again', async () => {
    serve({});
    const replace = await showChanging('bericht.html');
    const before = document.querySelector('iframe')!.getAttribute('src');
    await replace();
    expect(document.querySelector('iframe')!.getAttribute('src')).not.toBe(before);
  });

  it('reads a document again once it is saved again', async () => {
    serve({ '/fs/raw': bytes(office('docx', { title: 'Brief', lines: ['Liebe Anna'], time: T, size: 0 })) as BodyInit });
    const replace = await showChanging('brief.docx');
    const reads = () => vi.mocked(fetch).mock.calls.filter(([u]) => String(u).includes('/fs/raw')).length;
    const before = reads();
    await replace();
    expect(reads()).toBeGreaterThan(before);
  });
});

describe('fonts', () => {
  const faces: { family: string; source: ArrayBuffer }[] = [];
  const dropped: unknown[] = [];
  let broken = false;

  beforeEach(() => {
    faces.length = 0;
    dropped.length = 0;
    broken = false;
    vi.stubGlobal('FontFace', class {
      constructor(public family: string, public source: ArrayBuffer) { faces.push(this); }
      load() { return broken ? Promise.reject(new Error('no font')) : Promise.resolve(this); }
    });
    Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: Promise.resolve(), add: () => {}, delete: (f: unknown) => dropped.push(f) } });
  });

  it('shows a font in its own letters', async () => {
    serve({ '/fs/raw': font({ family: 'Hausschrift', style: 'Kursiv' }) as BodyInit });
    await show('hausschrift.ttf');
    expect(document.querySelector('.cv-font h2')?.textContent).toBe('Hausschrift Kursiv');
    const lines = [...document.querySelectorAll<HTMLElement>('.cv-font p')];
    expect(lines.length).toBeGreaterThan(3);
    expect(lines.every((l) => l.style.fontFamily.includes(faces[0].family))).toBe(true);
    expect(document.body.textContent).toContain(en.font.sample);
  });

  async function type(text: string) {
    const field = document.querySelector<HTMLInputElement>('.cv-font input')!;
    field.value = text;
    field.dispatchEvent(new Event('input'));
    await nextTick();
  }
  const samples = () => [...document.querySelectorAll('.cv-font .at')].map((p) => p.lastChild?.textContent);

  it('shows your own text in every size', async () => {
    serve({ '/fs/raw': font({ family: 'Hausschrift' }) as BodyInit });
    await show('hausschrift.ttf');
    await type('Grüß Gott');
    expect(samples().length).toBeGreaterThan(3);
    expect(samples().every((s) => s === 'Grüß Gott')).toBe(true);
  });

  it('keeps your own text for the next font', async () => {
    serve({ '/fs/raw': font({ family: 'Hausschrift' }) as BodyInit });
    await show('hausschrift.ttf', true);
    await type('Servus');
    app!.unmount();
    await show('andere.otf', true);
    expect(document.querySelector<HTMLInputElement>('.cv-font input')?.value).toBe('Servus');
    expect(samples().every((s) => s === 'Servus')).toBe(true);
    await type('');
    expect(samples().every((s) => s === en.font.sample)).toBe(true);
  });

  it('brings the sample sentence back with the reset button', async () => {
    serve({ '/fs/raw': font({ family: 'Hausschrift' }) as BodyInit });
    await show('hausschrift.ttf');
    expect(document.querySelector('.cv-font-reset')).toBeNull();
    await type('Servus');
    document.querySelector<HTMLButtonElement>('.cv-font-reset')!.click();
    await nextTick();
    expect(document.querySelector<HTMLInputElement>('.cv-font input')?.value).toBe('');
    expect(samples().every((s) => s === en.font.sample)).toBe(true);
  });

  it('shows every letter and six sizes up to 72 pixels in the quick look', async () => {
    serve({ '/fs/raw': font({ family: 'Hausschrift' }) as BodyInit });
    await show('hausschrift.ttf', true);
    expect(document.querySelectorAll('.cv-font .abc')).toHaveLength(3);
    const sizes = [...document.querySelectorAll<HTMLElement>('.cv-font .at')].map((p) => p.style.fontSize);
    expect(sizes).toHaveLength(6);
    expect(sizes.at(-1)).toBe('72px');
  });

  it('names a WOFF font by its file when it says nothing of itself', async () => {
    serve({ '/fs/raw': font({}, { woff: true }) as BodyInit });
    await show('icons.woff');
    expect(document.querySelector('.cv-font h2')?.textContent).toBe('icons');
  });

  it('lets go of the font once the preview moves on', async () => {
    serve({ '/fs/raw': font({ family: 'Hausschrift' }) as BodyInit });
    await show('hausschrift.otf');
    app!.unmount();
    app = undefined;
    expect(dropped).toEqual([faces[0]]);
  });

  it('shows a file that is no font in the hex view', async () => {
    broken = true;
    serve({ '/fs/raw': 'kein Font', '/fs/hex': JSON.stringify({ size: 9, offset: 0, data: btoa('kein Font') }) });
    await show('kaputt.ttf');
    expect(document.querySelector('.cv-hex .hx')?.textContent).toContain('kein Font');
    expect(document.querySelector('.cv-font')).toBeNull();
  });
});

describe('the whole file in the preview', () => {
  it('shows every line of a text', async () => {
    const text = Array.from({ length: 300 }, (_, i) => `Zeile ${i + 1}`).join('\n');
    serve({ '/fs/text': JSON.stringify({ path: '/mnt/user/docs/notizen.txt', size: text.length, mtime: '', encoding: 'utf-8', text }) });
    await show('notizen.txt', true);
    const lines = document.querySelectorAll('.cv-lines .ln');
    expect(lines).toHaveLength(300);
    expect(lines[299]?.textContent).toBe('Zeile 300');
  });

  it('shows every row of a spreadsheet', async () => {
    serve({ '/fs/raw': Array.from({ length: 40 }, (_, i) => `Posten ${i + 1};${i}`).join('\n') });
    await show('haushalt.csv', true);
    const rows = [...document.querySelectorAll('.cv-sheet tbody tr')];
    expect(rows.length).toBeGreaterThanOrEqual(40);
    expect(rows.some((r) => r.textContent?.includes('Posten 40'))).toBe(true);
  });
});

describe('a file the viewer does not know', () => {
  it('shows its icon and its properties in the preview instead of its bytes', async () => {
    serve({ '/fs/hex': JSON.stringify({ size: 4, offset: 0, data: btoa('MZ\x90\x00') }) });
    await show('setup.bin', true, { size: 2048, owner: 'jdp', group: 'users', mode: '0644' });
    const glance = document.querySelector('.cv-glance');
    expect(glance?.querySelector('.cv-glance-icon')).not.toBeNull();
    expect(glance?.textContent).toContain('setup.bin');
    expect(glance?.textContent).toContain('2 KB');
    expect(glance?.textContent).toContain('jdp:users');
    expect(document.querySelector('.cv-hex')).toBeNull();
  });

  it('keeps the bytes in the viewer', async () => {
    serve({ '/fs/hex': JSON.stringify({ size: 4, offset: 0, data: btoa('MZ\x90\x00') }) });
    await show('setup.bin');
    expect(document.querySelector('.cv-hex .hx')).not.toBeNull();
    expect(document.querySelector('.cv-glance')).toBeNull();
  });
});

describe('pages of a document', () => {
  // jsdom loads no pictures, so a page picture says it loaded as soon as it gets its address.
  class LoadedImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    naturalWidth = 1080;
    naturalHeight = 1527;
    set src(_: string) { setTimeout(() => this.onload?.()); }
  }

  it('shows every page in the preview, one below the other', async () => {
    vi.stubGlobal('Image', LoadedImage);
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:seite-1', revokeObjectURL: () => {} }));
    vi.stubGlobal('fetch', vi.fn(async () => new Response('png', { headers: { 'X-Page-Count': '3' } })));
    await show('vertrag.pdf', true);
    const pages = [...document.querySelectorAll<HTMLImageElement>('.cv-paper img')].map((i) => i.getAttribute('src')!);
    expect(pages).toHaveLength(3);
    expect(pages[0]).toBe('blob:seite-1');
    expect(new URL(pages[2]!, 'http://cc').searchParams.get('page')).toBe('3');
  });

  it("draws the preview's pages as large as the page itself, so a window that grows to it stays sharp", async () => {
    vi.stubGlobal('Image', LoadedImage);
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:seite-1', revokeObjectURL: () => {} }));
    vi.stubGlobal('fetch', vi.fn(async () => new Response('png', { headers: { 'X-Page-Count': '2', 'X-Page-Size': '1190x842' } })));
    await show('fellfarben.pdf', true);
    const paper = document.querySelector<HTMLElement>('.cv-paper')!;
    expect([paper.dataset.w, paper.dataset.h]).toEqual(['1587', '1123']);
    const widths = [...document.querySelectorAll<HTMLImageElement>('.cv-paper img')].map((i) => new URL(i.getAttribute('src')!, 'http://cc').searchParams.get('width'));
    expect(widths).toEqual(['1587', '1587']);
  });
});
