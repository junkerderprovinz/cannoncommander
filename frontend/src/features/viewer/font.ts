// The name, style and version a font gives itself in its name table. TrueType, OpenType and WOFF keep that table
// where it can be read; WOFF2 packs all its tables into one Brotli stream, which browsers cannot unpack.
export interface FontName { family: string; style: string; version: string }

const tag = (v: DataView, at: number) => String.fromCharCode(v.getUint8(at), v.getUint8(at + 1), v.getUint8(at + 2), v.getUint8(at + 3));

async function nameTable(data: ArrayBuffer): Promise<DataView | null> {
  const v = new DataView(data);
  if (tag(v, 0) === 'wOFF') {
    for (let i = 0; i < v.getUint16(12); i++) {
      const r = 44 + i * 20;
      if (tag(v, r) !== 'name') continue;
      const packed = data.slice(v.getUint32(r + 4), v.getUint32(r + 4) + v.getUint32(r + 8));
      if (v.getUint32(r + 8) === v.getUint32(r + 12)) return new DataView(packed);
      return new DataView(await new Response(new Response(packed).body!.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
    }
    return null;
  }
  if (v.getUint32(0) !== 0x00010000 && tag(v, 0) !== 'OTTO' && tag(v, 0) !== 'true') return null;
  for (let i = 0; i < v.getUint16(4); i++) {
    const r = 12 + i * 16;
    if (tag(v, r) === 'name') return new DataView(data, v.getUint32(r + 8), v.getUint32(r + 12));
  }
  return null;
}

// Windows names in US English come first, as font tools show them; Mac Roman names are the last resort.
function namesIn(t: DataView) {
  const best = new Map<number, { rank: number; text: string }>();
  const base = t.getUint16(4);
  for (let i = 0; i < t.getUint16(2); i++) {
    const r = 6 + i * 12;
    const platform = t.getUint16(r);
    if (platform > 3 || platform === 2) continue;
    const rank = platform === 3 ? (t.getUint16(r + 4) === 0x409 ? 0 : 1) : platform === 0 ? 2 : 3;
    const id = t.getUint16(r + 6);
    if ((best.get(id)?.rank ?? 9) <= rank) continue;
    const bytes = new Uint8Array(t.buffer, t.byteOffset + base + t.getUint16(r + 10), t.getUint16(r + 8));
    best.set(id, { rank, text: new TextDecoder(platform === 1 ? 'macintosh' : 'utf-16be').decode(bytes) });
  }
  return (id: number) => best.get(id)?.text ?? '';
}

export async function fontName(data: ArrayBuffer): Promise<FontName | null> {
  try {
    const table = await nameTable(data);
    if (!table) return null;
    const name = namesIn(table);
    const family = name(16) || name(1);
    return family ? { family, style: name(17) || name(2), version: name(5) } : null;
  } catch {
    // A damaged file points past its own end.
    return null;
  }
}
