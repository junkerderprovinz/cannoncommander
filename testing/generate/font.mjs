// Font files with nothing in them but a name table, which is all the viewer reads itself. A WOFF wraps the same
// table and, as the format asks, packs it only when that makes it smaller, which a long copyright line sees to.
import { deflateSync } from 'node:zlib';

const NAME_IDS = { copyright: 0, family: 1, style: 2, version: 5 };

function nameTable(names) {
  const strings = Object.entries(NAME_IDS)
    .filter(([key]) => names[key])
    .map(([key, id]) => ({ id, bytes: Buffer.from(names[key], 'utf16le').swap16() }));
  const head = Buffer.alloc(6 + strings.length * 12);
  head.writeUInt16BE(0, 0);
  head.writeUInt16BE(strings.length, 2);
  head.writeUInt16BE(head.length, 4);
  let at = 0;
  strings.forEach((s, i) => {
    const r = 6 + i * 12;
    head.writeUInt16BE(3, r);
    head.writeUInt16BE(1, r + 2);
    head.writeUInt16BE(0x409, r + 4);
    head.writeUInt16BE(s.id, r + 6);
    head.writeUInt16BE(s.bytes.length, r + 8);
    head.writeUInt16BE(at, r + 10);
    at += s.bytes.length;
  });
  return Buffer.concat([head, ...strings.map((s) => s.bytes)]);
}

export function font(names, o = {}) {
  const table = nameTable({ copyright: 'Copyright Hausschrift Hausschrift Hausschrift Hausschrift', ...names });
  if (!o.woff) {
    const head = Buffer.alloc(12 + 16);
    head.write(o.otf ? 'OTTO' : '\x00\x01\x00\x00', 0, 'latin1');
    head.writeUInt16BE(1, 4);
    head.write('name', 12, 'latin1');
    head.writeUInt32BE(head.length, 20);
    head.writeUInt32BE(table.length, 24);
    return new Uint8Array(Buffer.concat([head, table]));
  }
  const squeezed = deflateSync(table);
  const packed = squeezed.length < table.length ? squeezed : table;
  const head = Buffer.alloc(44 + 20);
  head.write('wOFF', 0, 'latin1');
  head.write('\x00\x01\x00\x00', 4, 'latin1');
  head.writeUInt32BE(head.length + packed.length, 8);
  head.writeUInt16BE(1, 12);
  head.write('name', 44, 'latin1');
  head.writeUInt32BE(head.length, 48);
  head.writeUInt32BE(packed.length, 52);
  head.writeUInt32BE(table.length, 56);
  return new Uint8Array(Buffer.concat([head, packed]));
}
