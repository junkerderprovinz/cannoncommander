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

// A Word 97 document whose text comes in pieces, each stored in one byte per character (Windows-1252) or, when wide
// is set, in UTF-16. Paragraphs end in \r, as Word keeps them.
export function wordDoc(pieces, { encrypted = false } = {}) {
  const TEXT_AT = 0x800;
  const parts = pieces.map((p) => (p.wide ? Buffer.from(p.text, 'utf16le') : Buffer.from(p.text, 'latin1')));
  const doc = Buffer.alloc(TEXT_AT + parts.reduce((n, b) => n + b.length, 0));
  doc.writeUInt16LE(0xa5ec, 0);
  doc.writeUInt16LE(0x00c1, 2);
  doc.writeUInt16LE(0x0200 | (encrypted ? 0x0100 : 0), 0x0a);
  doc.writeUInt16LE(14, 0x20);
  doc.writeUInt16LE(22, 0x3e);
  doc.writeUInt32LE(pieces.reduce((n, p) => n + p.text.length, 0), 0x4c);
  doc.writeUInt16LE(93, 0x9a);
  const cps = [0];
  const pcds = [];
  let at = TEXT_AT;
  pieces.forEach((p, i) => {
    parts[i].copy(doc, at);
    cps.push(cps.at(-1) + p.text.length);
    const pcd = Buffer.alloc(8);
    pcd.writeUInt32LE(p.wide ? at : (at * 2) | 0x40000000, 2);
    pcds.push(pcd);
    at += parts[i].length;
  });
  const plc = Buffer.concat([...cps.map((cp) => { const b = Buffer.alloc(4); b.writeUInt32LE(cp); return b; }), ...pcds]);
  const head = Buffer.alloc(5);
  head[0] = 2;
  head.writeUInt32LE(plc.length, 1);
  const clx = Buffer.concat([Buffer.from([1, 2, 0, 0xaa, 0xbb]), head, plc]);
  doc.writeUInt32LE(0, 0x1a2);
  doc.writeUInt32LE(clx.length, 0x1a6);
  return cfb({ WordDocument: doc, '1Table': clx });
}

function record(type, payload) {
  const head = Buffer.alloc(4);
  head.writeUInt16LE(type, 0);
  head.writeUInt16LE(payload.length, 2);
  return Buffer.concat([head, payload]);
}

// An Excel 97 workbook. Strings go into the shared string table, which is cut into CONTINUE records of at most chunk
// bytes, in the middle of a string if that is where the limit falls. Whole numbers become RK cells, others NUMBER
// cells, and a cell { f: value } becomes a formula with its cached result.
export function xlsBook(sheets, { chunk = 8224, encrypted = false } = {}) {
  const strings = [];
  const index = new Map();
  for (const s of sheets) {
    for (const row of s.rows) {
      for (const v of row) {
        if (typeof v === 'string' && !index.has(v)) index.set(v, strings.push(v) - 1);
      }
    }
  }
  const sst = [];
  let cur = [];
  let room = chunk - 8;
  const head = Buffer.alloc(8);
  head.writeUInt32LE(strings.length, 0);
  head.writeUInt32LE(strings.length, 4);
  cur.push(head);
  const close = () => { sst.push(Buffer.concat(cur)); cur = []; room = chunk; };
  for (const s of strings) {
    const wide = [...s].some((c) => c.charCodeAt(0) > 0xff);
    const per = wide ? 2 : 1;
    if (room < 3 + per) close();
    const h = Buffer.alloc(3);
    h.writeUInt16LE(s.length, 0);
    h[2] = wide ? 1 : 0;
    cur.push(h);
    room -= 3;
    let rest = s;
    for (;;) {
      const fit = Math.floor(room / per);
      const now = rest.slice(0, fit);
      cur.push(Buffer.from(now, wide ? 'utf16le' : 'latin1'));
      room -= now.length * per;
      rest = rest.slice(now.length);
      if (!rest) break;
      close();
      cur.push(Buffer.from([wide ? 1 : 0]));
      room -= 1;
    }
  }
  close();
  const bof = (dt) => { const b = Buffer.alloc(16); b.writeUInt16LE(0x0600, 0); b.writeUInt16LE(dt, 2); return record(0x0809, b); };
  const eof = record(0x000a, Buffer.alloc(0));
  const bound = sheets.map((s) => {
    const b = Buffer.alloc(8 + s.name.length);
    b[6] = s.name.length;
    b[7] = 0;
    Buffer.from(s.name, 'latin1').copy(b, 8);
    return b;
  });
  const globals = [bof(0x0005)];
  if (encrypted) globals.push(record(0x002f, Buffer.alloc(6)));
  let size = globals.reduce((n, b) => n + b.length, 0) + bound.reduce((n, b) => n + b.length + 4, 0);
  const sstRecords = sst.map((b, i) => record(i ? 0x003c : 0x00fc, b));
  size += sstRecords.reduce((n, b) => n + b.length, 0) + eof.length;
  const cell = (r, c) => { const b = Buffer.alloc(6); b.writeUInt16LE(r, 0); b.writeUInt16LE(c, 2); return b; };
  const bodies = sheets.map((s) => {
    const recs = [bof(0x0010)];
    s.rows.forEach((row, r) => row.forEach((v, c) => {
      if (v === null || v === undefined) return;
      if (typeof v === 'string') {
        const b = Buffer.alloc(4);
        b.writeUInt32LE(index.get(v));
        recs.push(record(0x00fd, Buffer.concat([cell(r, c), b])));
      } else if (typeof v === 'object') {
        const res = Buffer.alloc(14);
        if (typeof v.f === 'string') {
          res.writeUInt16LE(0xffff, 6);
          recs.push(record(0x0006, Buffer.concat([cell(r, c), res, Buffer.alloc(2)])));
          const s2 = Buffer.alloc(3 + v.f.length);
          s2.writeUInt16LE(v.f.length, 0);
          Buffer.from(v.f, 'latin1').copy(s2, 3);
          recs.push(record(0x0207, s2));
        } else {
          res.writeDoubleLE(v.f, 0);
          recs.push(record(0x0006, Buffer.concat([cell(r, c), res, Buffer.alloc(2)])));
        }
      } else if (Number.isInteger(v) && Math.abs(v) < 1 << 29) {
        const b = Buffer.alloc(4);
        b.writeInt32LE((v << 2) | 2);
        recs.push(record(0x027e, Buffer.concat([cell(r, c), b])));
      } else {
        const b = Buffer.alloc(8);
        b.writeDoubleLE(v);
        recs.push(record(0x0203, Buffer.concat([cell(r, c), b])));
      }
    }));
    recs.push(eof);
    return Buffer.concat(recs);
  });
  let at = size;
  bodies.forEach((b, i) => { bound[i].writeUInt32LE(at, 0); at += b.length; });
  const book = Buffer.concat([...globals, ...bound.map((b) => record(0x0085, b)), ...sstRecords, eof, ...bodies]);
  return cfb({ Workbook: book });
}

function atom(type, payload, { ver = 0, inst = 0 } = {}) {
  const head = Buffer.alloc(8);
  head.writeUInt16LE(ver | (inst << 4), 0);
  head.writeUInt16LE(type, 2);
  head.writeUInt32LE(payload.length, 4);
  return Buffer.concat([head, payload]);
}
const container = (type, kids, inst = 0) => atom(type, Buffer.concat(kids), { ver: 0xf, inst });

// A PowerPoint 97 show with the title and lines of each slide in its outline. An older edit of the document that
// PowerPoint left in front of the current one stands in the stream when stale is given.
export function pptShow(slides, { stale } = {}) {
  const docOf = (list) => container(0x03e8, [
    atom(0x03e9, Buffer.alloc(40)),
    container(0x0ff0, list.flatMap((s) => {
      const header = (t) => { const b = Buffer.alloc(4); b.writeUInt32LE(t); return atom(0x0f9f, b); };
      const out = [atom(0x03f3, Buffer.alloc(20)), header(0), atom(0x0fa0, Buffer.from(s.title, 'utf16le'))];
      if (s.lines.length) out.push(header(1), atom(0x0fa8, Buffer.from(s.lines.join('\r'), 'latin1')));
      return out;
    })),
  ]);
  return cfb({ 'PowerPoint Document': Buffer.concat([...(stale ? [docOf(stale)] : []), docOf(slides)]) });
}
