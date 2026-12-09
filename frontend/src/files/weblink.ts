// A link dragged out of a web page lands as an internet shortcut, the .url file Windows makes of it on the desktop.
import { call } from '@/api/client';
import { run } from '@/core/actions';
import { freeName, namesIn } from '@/ui/tools';

export interface DroppedLink { url: string; title: string }

type Data = Pick<DataTransfer, 'types' | 'getData'>;

const LINK_TYPES = ['text/x-moz-url', 'text/uri-list', 'text/html', 'text/plain'];
const web = (s: string) => (/^https?:\/\/\S+$/i.test(s) ? s : '');

export const carriesLink = (d: Data | null | undefined) => !!d && [...d.types].some((t) => t === 'text/uri-list' || t === 'text/x-moz-url');

// Firefox hands over the link's text with its address, Chrome and Edge only in the HTML of the link.
export function linkIn(d: Data | null | undefined): DroppedLink | null {
  if (!d || ![...d.types].some((t) => LINK_TYPES.includes(t))) return null;
  const [moz = '', mozTitle = ''] = d.getData('text/x-moz-url').split(/\r?\n/);
  const listed = d.getData('text/uri-list').split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith('#')) || '';
  const a = new DOMParser().parseFromString(d.getData('text/html'), 'text/html').querySelector('a[href]');
  const url = web(moz.trim()) || web(listed) || web(a?.getAttribute('href') || '') || web(d.getData('text/plain').trim());
  if (!url) return null;
  const title = (mozTitle || a?.textContent || '').trim();
  return { url, title: title === url ? '' : title };
}

export const shortcutText = (url: string) => `[InternetShortcut]\r\nURL=${url}\r\n`;

// The web address in a .url or a .desktop link, both written like an INI file, or in the XML of a Mac .webloc.
export function addressIn(text: string) {
  const m = /^\s*URL\s*=\s*(\S+)\s*$/im.exec(text) || /<key>URL<\/key>\s*<string>\s*([^<\s]+)\s*<\/string>/i.exec(text);
  return web(m?.[1] || '');
}

// Characters Windows refuses in a name become spaces, so the shortcut can be copied anywhere.
export function shortcutName(title: string, url: string) {
  const clean = title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120).trim();
  return (clean || new URL(url).hostname) + '.url';
}

export async function saveLink(link: DroppedLink, dest: string) {
  let title = link.title;
  if (!title) title = (await call<{ title?: string }>('/tools/webpage?url=' + encodeURIComponent(link.url)).catch(() => null))?.body?.title || '';
  const name = freeName(namesIn(dest), shortcutName(title, link.url));
  run('uploadFiles', [new File([shortcutText(link.url)], name, { type: 'application/internet-shortcut' })], dest);
}
