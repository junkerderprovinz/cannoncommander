import { describe, expect, it } from 'vitest';
import { font } from '../../../../testing/generate/font.mjs';
import { fontName } from './font';

const buf = (b: Uint8Array) => b.slice().buffer;

describe('the name a font gives itself', () => {
  it('comes from the name table of a TrueType font', async () => {
    expect(await fontName(buf(font({ family: 'Hausschrift', style: 'Kursiv', version: 'Version 2.001' })))).toEqual({ family: 'Hausschrift', style: 'Kursiv', version: 'Version 2.001' });
  });

  it('comes from an OpenType font the same way', async () => {
    expect((await fontName(buf(font({ family: 'Kanzlei' }, { otf: true }))))?.family).toBe('Kanzlei');
  });

  it('comes out of the compressed table of a WOFF font', async () => {
    expect((await fontName(buf(font({ family: 'Webschrift', style: 'Fett' }, { woff: true }))))?.style).toBe('Fett');
  });

  it('is missing from a file that is no font', async () => {
    expect(await fontName(new TextEncoder().encode('kein Font').buffer)).toBeNull();
  });
});
