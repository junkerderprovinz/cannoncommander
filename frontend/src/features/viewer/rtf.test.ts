import { describe, expect, it } from 'vitest';
import { readRtf } from './rtf';

const rtf = (body: string) => `{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0\\fswiss Helvetica;}}{\\colortbl;\\red255\\green0\\blue0;}{\\*\\generator Writer;}{\\info{\\title Brief}}\\f0\\fs24 ${body}}`;

describe('rich text', () => {
  it('keeps paragraphs, line breaks, bold, italic and underlined words', () => {
    expect(readRtf(rtf('Hallo {\\b Welt}, \\i schief\\i0  und \\ul unten\\ulnone .\\line Neue Zeile\\par Zweiter Absatz\\par'))).toBe(
      '<p>Hallo <b>Welt</b>, <i>schief</i> und <u>unten</u>.<br>Neue Zeile</p><p>Zweiter Absatz</p>');
  });

  it('decodes code page bytes and Unicode with its stand-in', () => {
    expect(readRtf(rtf("Gr\\'fc\\'dfe \\u8364? und \\uc2\\u20013\\'3f\\'3f!\\par"))).toBe('<p>Grüße € und 中!</p>');
  });

  it('leaves out fonts, colours, metadata, pictures and field codes but keeps a field\'s result', () => {
    const out = readRtf(rtf('{\\pict\\pngblip 89504e47}{\\field{\\*\\fldinst HYPERLINK "https://example.org"}{\\fldrslt Beispiel}}\\par'));
    expect(out).toBe('<p>Beispiel</p>');
  });

  it('writes escaped braces and backslashes as text and markup as text', () => {
    expect(readRtf(rtf('\\{a\\} \\\\ <b>\\par'))).toBe('<p>{a} \\ &lt;b&gt;</p>');
  });

  it('turns down what is no RTF', () => {
    expect(() => readRtf('Hallo')).toThrow();
  });
});
