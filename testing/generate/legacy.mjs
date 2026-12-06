// Small but real files in the formats Office 97 to 2003, Outlook and LibreOffice write: the compound file that holds
// the older ones, Outlook's msg, Word, Excel and PowerPoint documents, and OpenDocument. Each builder returns a Buffer.
import { zip } from './formats.mjs';

const SECTOR = 512;
const MINI = 64;
const CUTOFF = 4096;
const END = 0xfffffffe;
const FREE = 0xffffffff;
const FATSECT = 0xfffffffd;
const NONE = 0xffffffff;

// A compound file (version 3) holding the given streams, keyed by their path such as "__attach_version1.0_#00000000/x".
// Storages come from the paths. Streams under 4096 bytes go into the mini stream, as the format asks.
export function cfb(streams) {
  const root = { name: 'Root Entry', type: 5, kids: new Map() };
  for (const [path, data] of Object.entries(streams)) {
    const parts = path.split('/');
    let at = root;
    for (const p of parts.slice(0, -1)) {
      if (!at.kids.has(p)) at.kids.set(p, { name: p, type: 1, kids: new Map() });
      at = at.kids.get(p);
    }
    at.kids.set(parts.at(-1), { name: parts.at(-1), type: 2, data: Buffer.from(data) });
  }
  const entries = [];
  (function add(e) {
    e.id = entries.length;
    entries.push(e);
    for (const k of e.kids?.values() ?? []) add(k);
  })(root);
  const small = entries.filter((e) => e.type === 2 && e.data.length < CUTOFF);
  const big = entries.filter((e) => e.type === 2 && e.data.length >= CUTOFF);
  let mini = Buffer.alloc(0);
  const miniFat = [];
  for (const e of small) {
    const n = Math.ceil(e.data.length / MINI);
    e.start = n ? miniFat.length : END;
    for (let i = 0; i < n; i++) miniFat.push(i === n - 1 ? END : miniFat.length + 1);
    mini = Buffer.concat([mini, e.data, Buffer.alloc(n * MINI - e.data.length)]);
  }
  const sectors = (bytes) => Math.ceil(bytes / SECTOR);
  const dirSectors = sectors(entries.length * 128);
  const miniFatSectors = sectors(miniFat.length * 4);
  const miniSectors = sectors(mini.length);
  const bigSectors = big.reduce((n, e) => n + sectors(e.data.length), 0);
  let fatSectors = 1;
  while (fatSectors * 128 < fatSectors + dirSectors + miniFatSectors + miniSectors + bigSectors) fatSectors++;
  const fat = [];
  const chain = (n) => {
    const start = fat.length;
    for (let i = 0; i < n; i++) fat.push(i === n - 1 ? END : fat.length + 1);
    return n ? start : END;
  };
  for (let i = 0; i < fatSectors; i++) fat.push(FATSECT);
  const dirStart = chain(dirSectors);
  const miniFatStart = chain(miniFatSectors);
  root.start = chain(miniSectors);
  root.size = mini.length;
  for (const e of big) e.start = chain(sectors(e.data.length));
  while (fat.length < fatSectors * 128) fat.push(FREE);

  const dir = Buffer.alloc(dirSectors * SECTOR);
  for (const e of entries) {
    const o = e.id * 128;
    const kids = [...(e.kids?.values() ?? [])];
    for (let k = 0; k < kids.length; k++) kids[k].right = k + 1 < kids.length ? kids[k + 1].id : NONE;
    e.child = kids.length ? kids[0].id : NONE;
    const name = Buffer.from(e.name + '\0', 'utf16le');
    name.copy(dir, o);
    dir.writeUInt16LE(name.length, o + 64);
    dir[o + 66] = e.type;
    dir[o + 67] = 1;
    dir.writeUInt32LE(NONE, o + 68);
    dir.writeUInt32LE(e.right ?? NONE, o + 72);
    dir.writeUInt32LE(e.child, o + 76);
    dir.writeUInt32LE(e.type === 1 ? 0 : e.start ?? END, o + 116);
    dir.writeUInt32LE(e.type === 2 ? e.data.length : e.size ?? 0, o + 120);
  }
  for (let i = entries.length; i < dirSectors * 4; i++) {
    for (const at of [68, 72, 76]) dir.writeUInt32LE(NONE, i * 128 + at);
  }

  const head = Buffer.alloc(SECTOR);
  Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]).copy(head);
  head.writeUInt16LE(0x3e, 24);
  head.writeUInt16LE(3, 26);
  head.writeUInt16LE(0xfffe, 28);
  head.writeUInt16LE(9, 30);
  head.writeUInt16LE(6, 32);
  head.writeUInt32LE(fatSectors, 44);
  head.writeUInt32LE(dirStart, 48);
  head.writeUInt32LE(CUTOFF, 56);
  head.writeUInt32LE(miniFatStart, 60);
  head.writeUInt32LE(miniFatSectors, 64);
  head.writeUInt32LE(END, 68);
  for (let i = 0; i < 109; i++) head.writeUInt32LE(i < fatSectors ? i : FREE, 76 + i * 4);

  const u32s = (list, n) => {
    const b = Buffer.alloc(n * SECTOR, 0xff);
    list.forEach((v, i) => b.writeUInt32LE(v >>> 0, i * 4));
    return b;
  };
  const pad = (b) => Buffer.concat([b, Buffer.alloc(sectors(b.length) * SECTOR - b.length)]);
  return Buffer.concat([head, u32s(fat, fatSectors), dir, u32s(miniFat, miniFatSectors), pad(mini), ...big.map((e) => pad(e.data))]);
}

// FILETIME, the 100 ns ticks since 1601 that Windows keeps times in.
function filetime(date) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE((BigInt(date.getTime()) + 11644473600000n) * 10000n);
  return b;
}

// An Outlook message with its subject, sender, recipients, plain and HTML body, sending time and attachments.
export function msg({ subject, from, email, to, cc = '', body, html, date, files = [] }) {
  const text = (id, s) => [`__substg1.0_${id}001F`, Buffer.from(s, 'utf16le')];
  const streams = Object.fromEntries([
    text('0037', subject), text('0C1A', from), text('5D01', email), text('0E04', to), text('0E03', cc), text('1000', body),
  ]);
  if (html) streams['__substg1.0_10130102'] = Buffer.from(html, 'utf8');
  const props = Buffer.alloc(32 + 16);
  props.writeUInt32LE(0x00390040, 32);
  props.writeUInt32LE(6, 36);
  filetime(date).copy(props, 40);
  streams['__properties_version1.0'] = props;
  files.forEach((name, i) => {
    const dir = `__attach_version1.0_#${String(i).padStart(8, '0')}`;
    streams[`${dir}/__substg1.0_3707001F`] = Buffer.from(name, 'utf16le');
    streams[`${dir}/__substg1.0_37010102`] = Buffer.from('Inhalt');
  });
  return cfb(streams);
}

const flat = (layout) => {
  const out = Buffer.alloc(layout.length);
  for (const c of layout.chunks) Buffer.from(c.buf).copy(out, c.offset);
  return out;
};
const NS_ODF = [
  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"', 'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"',
  'xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"', 'xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"',
  'xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"', 'xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"',
  'xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0"',
].join(' ');

// An OpenDocument package of the given type (text, spreadsheet or presentation) around the body's XML, with the
// automatic styles given and, when one is given, the thumbnail LibreOffice keeps.
export function odf(type, body, { styles = '', thumbnail } = {}) {
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS_ODF}><office:automatic-styles>${styles}</office:automatic-styles><office:body><office:${type}>${body}</office:${type}></office:body></office:document-content>`;
  const entries = [
    { name: 'mimetype', data: Buffer.from(`application/vnd.oasis.opendocument.${type}`) },
    { name: 'content.xml', data: Buffer.from(content) },
  ];
  if (thumbnail) entries.push({ name: 'Thumbnails/thumbnail.png', data: Buffer.from(thumbnail) });
  return flat(zip(entries));
}
