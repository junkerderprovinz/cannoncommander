// The compound file that Office 97 to 2003 and Outlook keep their documents in: a small FAT file system inside one
// file. readCfb hands back every stream by its path, storages joined with a slash.

const MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const END = 0xfffffffe;
const NONE = 0xffffffff;

export function readCfb(data: Uint8Array): Map<string, Uint8Array> {
  if (data.length < 512 || MAGIC.some((b, i) => data[i] !== b)) throw new Error('not a compound file');
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const u32 = (at: number) => v.getUint32(at, true);
  const size = 1 << v.getUint16(30, true);
  const miniSize = 1 << v.getUint16(32, true);
  const cutoff = u32(56);
  const sector = (n: number) => data.subarray(512 + n * size, 512 + (n + 1) * size);

  // The FAT's own sectors are listed in the header and, past 109 of them, in a chain of DIFAT sectors.
  const fatSectors: number[] = [];
  for (let i = 0; i < 109; i++) fatSectors.push(u32(76 + i * 4));
  for (let d = u32(68), hops = 0; d !== END && d !== NONE && hops < 1 << 16; hops++) {
    const s = sector(d);
    const sv = new DataView(s.buffer, s.byteOffset, s.byteLength);
    for (let i = 0; i < size / 4 - 1; i++) fatSectors.push(sv.getUint32(i * 4, true));
    d = sv.getUint32(size - 4, true);
  }
  const fat: number[] = [];
  for (const n of fatSectors.slice(0, u32(44))) {
    const s = sector(n);
    const sv = new DataView(s.buffer, s.byteOffset, s.byteLength);
    for (let i = 0; i < size / 4; i++) fat.push(sv.getUint32(i * 4, true));
  }
  const chain = (start: number, table: number[]) => {
    const out: number[] = [];
    for (let n = start; n !== END && n < table.length && out.length <= table.length; n = table[n]!) out.push(n);
    return out;
  };
  const read = (start: number) => {
    const ns = chain(start, fat);
    const out = new Uint8Array(ns.length * size);
    ns.forEach((n, i) => out.set(sector(n), i * size));
    return out;
  };

  const dir = read(u32(48));
  const dv = new DataView(dir.buffer);
  const entry = (i: number) => {
    const o = i * 128;
    const nameLen = Math.max(0, Math.min(64, dv.getUint16(o + 64, true)) - 2);
    return {
      name: new TextDecoder('utf-16le').decode(dir.subarray(o, o + nameLen)),
      type: dir[o + 66]!, left: dv.getUint32(o + 68, true), right: dv.getUint32(o + 72, true), child: dv.getUint32(o + 76, true),
      start: dv.getUint32(o + 116, true), size: dv.getUint32(o + 120, true),
    };
  };
  const root = entry(0);
  const miniStream = read(root.start);
  const miniFatBytes = u32(64) ? read(u32(60)) : new Uint8Array(0);
  const mv = new DataView(miniFatBytes.buffer);
  const miniFat = Array.from({ length: miniFatBytes.length / 4 }, (_, i) => mv.getUint32(i * 4, true));
  const stream = (e: ReturnType<typeof entry>) => {
    if (e.size >= cutoff) return read(e.start).subarray(0, e.size);
    const ns = chain(e.start, miniFat);
    const out = new Uint8Array(ns.length * miniSize);
    ns.forEach((n, i) => out.set(miniStream.subarray(n * miniSize, (n + 1) * miniSize), i * miniSize));
    return out.subarray(0, e.size);
  };

  const out = new Map<string, Uint8Array>();
  const seen = new Set<number>();
  const walk = (i: number, prefix: string) => {
    if (i === NONE || seen.has(i) || (i + 1) * 128 > dir.length) return;
    seen.add(i);
    const e = entry(i);
    walk(e.left, prefix);
    walk(e.right, prefix);
    if (e.type === 2) out.set(prefix + e.name, stream(e));
    else if (e.type === 1) walk(e.child, prefix + e.name + '/');
  };
  walk(root.child, '');
  return out;
}
