// The binary formats of Office 97 to 2003, read far enough for the built-in preview: the paragraphs of a Word
// document, the cell values of an Excel workbook and the outline text of a PowerPoint show. All three live in a
// compound file.
import { readCfb } from './cfb';
import type { Cell, Sheet, Slide } from './ooxml';

const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const utf16 = new TextDecoder('utf-16le');
const cp1252 = new TextDecoder('windows-1252');
const latin1 = new TextDecoder('latin1');

function stream(data: Uint8Array, ...names: string[]) {
  const streams = readCfb(data);
  for (const n of names) {
    const s = streams.get(n);
    if (s) return { s, streams };
  }
  throw new Error(`no ${names[0]} stream`);
}

export function readDoc(data: Uint8Array): string {
  const { s: doc, streams } = stream(data, 'WordDocument');
  const v = view(doc);
  if (v.getUint16(0, true) !== 0xa5ec) throw new Error('not a Word 97 document');
  const flags = v.getUint16(0x0a, true);
  if (flags & 0x0100) throw new Error('the document is encrypted');
  const table = streams.get(flags & 0x0200 ? '1Table' : '0Table');
  if (!table) throw new Error('no table stream');
  const ccpText = v.getUint32(0x4c, true);
  const fcClx = v.getUint32(0x1a2, true), lcbClx = v.getUint32(0x1a6, true);
  const clx = table.subarray(fcClx, fcClx + lcbClx);
  const cv = view(clx);
  // The piece table comes after any number of property blocks, each 0x01 and its size.
  let i = 0;
  while (clx[i] === 0x01) i += 3 + cv.getUint16(i + 1, true);
  if (clx[i] !== 0x02) throw new Error('no piece table');
  const lcb = cv.getUint32(i + 1, true);
  const plc = clx.subarray(i + 5, i + 5 + lcb);
  const pv = view(plc);
  const n = (lcb - 4) / 12;
  let text = '';
  for (let k = 0; k < n; k++) {
    const start = pv.getUint32(k * 4, true), end = Math.min(pv.getUint32((k + 1) * 4, true), ccpText);
    if (end <= start) continue;
    const fc = pv.getUint32((n + 1) * 4 + k * 8 + 2, true);
    if (fc & 0x40000000) {
      const at = (fc & ~0x40000000) / 2;
      text += cp1252.decode(doc.subarray(at, at + end - start));
    } else {
      text += utf16.decode(doc.subarray(fc, fc + (end - start) * 2));
    }
  }
  // A field is \x13 code \x14 result \x15, and fields nest; only the results are shown.
  const fields: boolean[] = [];
  let shown = '';
  for (const c of text) {
    if (c === '\x13') fields.push(false);
    else if (c === '\x14') fields[fields.length - 1] = true;
    else if (c === '\x15') fields.pop();
    else if (fields.every(Boolean)) shown += c;
  }
  shown = shown.replace(/\x07/g, '\t').replace(/\x0c/g, '\r').replace(/\x1e/g, '-').replace(/[\x01\x08\x1f]/g, '');
  const out = document.createElement('div');
  for (const para of shown.replace(/\r$/, '').split('\r')) {
    const p = out.appendChild(document.createElement('p'));
    para.split('\x0b').forEach((line, k) => {
      if (k) p.appendChild(document.createElement('br'));
      if (line) p.appendChild(document.createTextNode(line));
    });
  }
  return out.innerHTML;
}

const ERRORS: Record<number, string> = { 0x00: '#NULL!', 0x07: '#DIV/0!', 0x0f: '#VALUE!', 0x17: '#REF!', 0x1d: '#NAME?', 0x24: '#NUM!', 0x2a: '#N/A' };

// An RK packs a number into 30 bits: a whole number, or the top of a double, either of them maybe times 100.
function rk(x: number) {
  let n: number;
  if (x & 2) n = x >> 2;
  else {
    const b = new DataView(new ArrayBuffer(8));
    b.setUint32(4, x & 0xfffffffc, true);
    n = b.getFloat64(0, true);
  }
  return x & 1 ? n / 100 : n;
}

export function readXls(data: Uint8Array, fmt: (n: number) => string = String): Sheet[] {
  const { s: book } = stream(data, 'Workbook');
  const v = view(book);
  const records = (from: number) => {
    const out: { type: number; body: Uint8Array }[] = [];
    for (let at = from; at + 4 <= book.length;) {
      const type = v.getUint16(at, true), len = v.getUint16(at + 2, true);
      out.push({ type, body: book.subarray(at + 4, at + 4 + len) });
      at += 4 + len;
      if (type === 0x000a) break;
    }
    return out;
  };
  const globals = records(0);
  if (globals[0]?.type !== 0x0809 || view(globals[0].body).getUint16(0, true) !== 0x0600) throw new Error('not an Excel 97 workbook');
  const sheets: { name: string; at: number }[] = [];
  let strings: string[] = [];
  for (let k = 0; k < globals.length; k++) {
    const { type, body } = globals[k]!;
    if (type === 0x002f) throw new Error('the workbook is encrypted');
    if (type === 0x0085 && body[5] === 0) {
      const cch = body[6]!, wide = body[7]! & 1;
      sheets.push({ at: view(body).getUint32(0, true), name: (wide ? utf16 : latin1).decode(body.subarray(8, 8 + cch * (wide ? 2 : 1))) });
    }
    if (type === 0x00fc) {
      const chunks = [body];
      while (globals[k + 1]?.type === 0x003c) chunks.push(globals[++k]!.body);
      strings = sharedStrings(chunks);
    }
  }
  return sheets.map(({ name, at }) => {
    const rows: Cell[][] = [];
    const put = (r: number, c: number, cell: Cell) => { (rows[r] ??= [])[c] = cell; };
    const num = (r: number, c: number, n: number) => put(r, c, { v: fmt(n), num: true });
    let pending: [number, number] | null = null;
    for (const { type, body } of records(at)) {
      const bv = view(body);
      const r = body.length >= 4 ? bv.getUint16(0, true) : 0, c = body.length >= 4 ? bv.getUint16(2, true) : 0;
      if (type === 0x00fd) put(r, c, { v: strings[bv.getUint32(6, true)] ?? '' });
      else if (type === 0x0203) num(r, c, bv.getFloat64(6, true));
      else if (type === 0x027e) num(r, c, rk(bv.getUint32(6, true)));
      else if (type === 0x00bd) {
        for (let i = 0; 6 + i * 6 + 6 <= body.length - 2; i++) num(r, c + i, rk(bv.getUint32(6 + i * 6 + 2, true)));
      } else if (type === 0x0204) put(r, c, { v: xlString(body, 6) });
      else if (type === 0x0205) put(r, c, { v: body[7] ? ERRORS[body[6]!] ?? '#?' : body[6] ? 'WAHR' : 'FALSCH' });
      else if (type === 0x0006) {
        if (bv.getUint16(12, true) !== 0xffff) num(r, c, bv.getFloat64(6, true));
        else if (body[6] === 0) pending = [r, c];
        else if (body[6] === 1) put(r, c, { v: body[8] ? 'WAHR' : 'FALSCH' });
        else if (body[6] === 2) put(r, c, { v: ERRORS[body[8]!] ?? '#?' });
      } else if (type === 0x0207 && pending) {
        put(pending[0], pending[1], { v: xlString(body, 0) });
        pending = null;
      }
    }
    for (let k = 0; k < rows.length; k++) rows[k] ??= [];
    return { name, rows };
  });
}

// A string with a two byte length and a flags byte whose lowest bit says two bytes a character.
function xlString(b: Uint8Array, at: number) {
  const cch = view(b).getUint16(at, true), wide = b[at + 2]! & 1;
  return (wide ? utf16 : latin1).decode(b.subarray(at + 3, at + 3 + cch * (wide ? 2 : 1)));
}

// The shared string table runs on into CONTINUE records. A string cut there goes on after a fresh flags byte, which
// may switch between one and two bytes a character.
function sharedStrings(chunks: Uint8Array[]) {
  let ci = 0, at = 8;
  const count = view(chunks[0]!).getUint32(4, true);
  const byte = () => {
    if (at >= chunks[ci]!.length) {
      ci++;
      at = 0;
    }
    const c = chunks[ci];
    if (!c) throw new Error('the string table ends early');
    return c[at++]!;
  };
  const u16 = () => byte() | (byte() << 8);
  const u32 = () => (u16() | (u16() << 16)) >>> 0;
  const out: string[] = [];
  for (let k = 0; k < count; k++) {
    const cch = u16();
    const flags = byte();
    let wide = flags & 1;
    const runs = flags & 8 ? u16() : 0;
    const ext = flags & 4 ? u32() : 0;
    let s = '';
    for (let n = 0; n < cch; n++) {
      if (at >= chunks[ci]!.length) {
        ci++;
        at = 0;
        wide = byte() & 1;
      }
      s += String.fromCharCode(wide ? u16() : byte());
    }
    for (let n = 0; n < runs * 4 + ext; n++) byte();
    out.push(s);
  }
  return out;
}

export function readPpt(data: Uint8Array): { slides: Slide[]; thumbnail?: Uint8Array } {
  const { s: ppt } = stream(data, 'PowerPoint Document');
  const v = view(ppt);
  const children = (from: number, to: number) => {
    const out: { type: number; inst: number; body: [number, number] }[] = [];
    for (let at = from; at + 8 <= to;) {
      const head = v.getUint16(at, true), len = v.getUint32(at + 4, true);
      out.push({ type: v.getUint16(at + 2, true), inst: head >> 4, body: [at + 8, Math.min(to, at + 8 + len)] });
      at += 8 + len;
    }
    return out;
  };
  // Saving in place appends a new edit, so the last document container is the current one.
  const doc = children(0, ppt.length).filter((r) => r.type === 0x03e8).at(-1);
  const list = doc && children(...doc.body).find((r) => r.type === 0x0ff0 && r.inst === 0);
  if (!list) throw new Error('no slide list');
  const slides: Slide[] = [];
  let kind = 1;
  for (const r of children(...list.body)) {
    const body = ppt.subarray(...r.body);
    if (r.type === 0x03f3) slides.push({ title: '', lines: [] });
    else if (r.type === 0x0f9f) kind = view(body).getUint32(0, true);
    else if ((r.type === 0x0fa0 || r.type === 0x0fa8) && slides.length) {
      const text = (r.type === 0x0fa0 ? utf16 : latin1).decode(body);
      const s = slides.at(-1)!;
      const lines = text.split(/[\r\v]/).map((l) => l.trim()).filter(Boolean);
      if ((kind === 0 || kind === 6) && !s.title) s.title = lines.join(' ');
      else s.lines.push(...lines);
    }
  }
  if (!slides.length) throw new Error('no slides');
  return { slides };
}
