import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { addMessages, setLanguage } from '@/i18n';
import de from '../de.json';
import en from '../en.json';
import Stage from '../Stage.vue';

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

async function show(name: string, compact = false) {
  app = createApp({ render: () => h(Stage, { n: { name, size: 10, time: 1 }, folder: '/mnt/user/docs', sibs: [], compact }) });
  app.mount(document.body.appendChild(document.createElement('div')));
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 0));
    await nextTick();
  }
}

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
