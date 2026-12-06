// Enough of OpenDocument for the built-in preview: the text of a document with its headings, emphasis, lists and
// tables, the cells of a spreadsheet, and the text of each slide with LibreOffice's thumbnail.
import { strFromU8, unzipSync } from 'fflate';
import type { Cell, Sheet, Slide } from './ooxml';

const NS = {
  office: 'urn:oasis:names:tc:opendocument:xmlns:office:1.0',
  text: 'urn:oasis:names:tc:opendocument:xmlns:text:1.0',
  table: 'urn:oasis:names:tc:opendocument:xmlns:table:1.0',
  style: 'urn:oasis:names:tc:opendocument:xmlns:style:1.0',
  fo: 'urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0',
  presentation: 'urn:oasis:names:tc:opendocument:xmlns:presentation:1.0',
};
// A spreadsheet repeats its last empty row and column to the end of the grid; nobody reads that far.
const MAX_ROWS = 20000;
const MAX_COLS = 1000;

function content(data: Uint8Array) {
  const files = unzipSync(data, { filter: (f) => f.name === 'content.xml' || f.name === 'Thumbnails/thumbnail.png' });
  const doc = new DOMParser().parseFromString(strFromU8(files['content.xml'] ?? new Uint8Array()), 'application/xml');
  if (doc.getElementsByTagName('parsererror').length || !doc.documentElement) throw new Error('not an OpenDocument file');
  return { doc, thumbnail: files['Thumbnails/thumbnail.png'] };
}
const kids = (n: Element) => [...n.children];
const is = (n: Element, ns: keyof typeof NS, local: string) => n.namespaceURI === NS[ns] && n.localName === local;
const attr = (n: Element, ns: keyof typeof NS, local: string) => n.getAttributeNS(NS[ns], local);
const body = (doc: Document, kind: string) => doc.getElementsByTagNameNS(NS.office, kind)[0];

// The plain text of a paragraph, with the spaces and tabs ODF writes as elements.
function plain(n: Node): string {
  if (n.nodeType === Node.TEXT_NODE) return n.textContent ?? '';
  if (!(n instanceof Element)) return '';
  if (is(n, 'text', 's')) return ' '.repeat(Number(attr(n, 'text', 'c') ?? 1));
  if (is(n, 'text', 'tab')) return '\t';
  if (is(n, 'text', 'line-break')) return '\n';
  return [...n.childNodes].map(plain).join('');
}

export function readOdt(data: Uint8Array): string {
  const { doc } = content(data);
  const weight = new Map<string, string[]>();
  for (const s of doc.getElementsByTagNameNS(NS.style, 'style')) {
    const p = s.getElementsByTagNameNS(NS.style, 'text-properties')[0];
    const tags = [];
    if (p && attr(p, 'fo', 'font-weight') === 'bold') tags.push('b');
    if (p && attr(p, 'fo', 'font-style') === 'italic') tags.push('i');
    if (p && attr(p, 'style', 'text-underline-style') && attr(p, 'style', 'text-underline-style') !== 'none') tags.push('u');
    weight.set(attr(s, 'style', 'name') ?? '', tags);
  }
  const out = document.createElement('div');
  const inline = (n: Node, to: Node) => {
    if (n.nodeType === Node.TEXT_NODE) return void to.appendChild(document.createTextNode(n.textContent ?? ''));
    if (!(n instanceof Element)) return;
    if (is(n, 'text', 'line-break')) return void to.appendChild(document.createElement('br'));
    if (is(n, 'text', 's') || is(n, 'text', 'tab')) return void to.appendChild(document.createTextNode(plain(n)));
    let at = to;
    if (is(n, 'text', 'span')) {
      for (const tag of weight.get(attr(n, 'text', 'style-name') ?? '') ?? []) at = at.appendChild(document.createElement(tag));
    }
    for (const c of n.childNodes) inline(c, at);
  };
  const block = (n: Element, to: Node) => {
    if (is(n, 'text', 'h')) {
      const h = to.appendChild(document.createElement(`h${Math.min(6, Math.max(1, Number(attr(n, 'text', 'outline-level') ?? 1)))}`));
      for (const c of n.childNodes) inline(c, h);
    } else if (is(n, 'text', 'p')) {
      const p = to.appendChild(document.createElement('p'));
      for (const c of n.childNodes) inline(c, p);
    } else if (is(n, 'text', 'list')) {
      const ul = to.appendChild(document.createElement('ul'));
      for (const item of kids(n).filter((k) => is(k, 'text', 'list-item'))) {
        const li = ul.appendChild(document.createElement('li'));
        for (const k of kids(item)) block(k, li);
      }
    } else if (is(n, 'table', 'table')) {
      const tbody = to.appendChild(document.createElement('table')).appendChild(document.createElement('tbody'));
      for (const row of n.getElementsByTagNameNS(NS.table, 'table-row')) {
        const tr = tbody.appendChild(document.createElement('tr'));
        for (const cell of kids(row).filter((k) => is(k, 'table', 'table-cell'))) {
          const td = tr.appendChild(document.createElement('td'));
          for (const k of kids(cell)) block(k, td);
        }
      }
    } else if (is(n, 'text', 'section') || is(n, 'text', 'list-header')) {
      for (const k of kids(n)) block(k, to);
    }
  };
  const text = body(doc, 'text');
  if (!text) throw new Error('not an OpenDocument text');
  for (const k of kids(text)) block(k, out);
  return out.innerHTML;
}

// "of:=SUM([.B2:.B3])" as a person writes it, =SUM(B2:B3).
const formula = (f: string) => f.replace(/^of:/, '').replace(/\[\$?([^\]]*)\]/g, (_, r: string) => r.replace(/(^|:)\$?[^.:]*\./g, '$1').replace(/\$/g, ''));

export function readOds(data: Uint8Array, fmt: (n: number) => string = String): Sheet[] {
  const { doc } = content(data);
  const book = body(doc, 'spreadsheet');
  if (!book) throw new Error('not an OpenDocument spreadsheet');
  return kids(book).filter((t) => is(t, 'table', 'table')).map((t) => {
    const rows: Cell[][] = [];
    let r = 0;
    for (const row of t.getElementsByTagNameNS(NS.table, 'table-row')) {
      const times = Number(attr(row, 'table', 'number-rows-repeated') ?? 1);
      let c = 0;
      const cells: Cell[] = [];
      for (const cell of kids(row)) {
        const span = Number(attr(cell, 'table', 'number-columns-repeated') ?? 1);
        const type = attr(cell, 'office', 'value-type');
        const value = attr(cell, 'office', 'value');
        const v = type && ['float', 'percentage', 'currency'].includes(type) && value !== null ? fmt(Number(value)) : plain(cell).trim();
        const f = attr(cell, 'table', 'formula');
        if (v || f) {
          for (let k = 0; k < span && c + k < MAX_COLS; k++) {
            cells[c + k] = { v, ...(type && ['float', 'percentage', 'currency'].includes(type) ? { num: true } : {}), ...(f ? { f: formula(f) } : {}) };
          }
        }
        c += span;
      }
      if (cells.length) for (let k = 0; k < times && r + k < MAX_ROWS; k++) rows[r + k] = [...cells];
      r += times;
      if (r >= MAX_ROWS) break;
    }
    for (let k = 0; k < rows.length; k++) rows[k] ??= [];
    return { name: attr(t, 'table', 'name') || '', rows };
  });
}

export function readOdp(data: Uint8Array): { slides: Slide[]; thumbnail?: Uint8Array } {
  const { doc, thumbnail } = content(data);
  const show = body(doc, 'presentation');
  if (!show) throw new Error('not an OpenDocument presentation');
  const slides = [...show.getElementsByTagNameNS('urn:oasis:names:tc:opendocument:xmlns:drawing:1.0', 'page')].map((page) => {
    const frames = [...page.getElementsByTagNameNS('urn:oasis:names:tc:opendocument:xmlns:drawing:1.0', 'frame')];
    const lines = (f: Element) => [...f.getElementsByTagNameNS(NS.text, 'p')].map((p) => plain(p).trim()).filter(Boolean);
    const titled = frames.find((f) => attr(f, 'presentation', 'class') === 'title');
    const all = frames.filter((f) => f !== titled).flatMap(lines);
    const title = titled ? lines(titled).join(' ') : all.shift() ?? '';
    return { title, lines: all };
  });
  return { slides, thumbnail };
}
