import { describe, expect, it } from 'vitest';
import { pptShow, wordDoc, xlsBook } from '../../../../testing/generate/legacy.mjs';
import { readDoc, readPpt, readXls } from './legacy';

describe('Word 97 documents', () => {
  it('reads the paragraphs from pieces of one and two bytes a character', () => {
    const html = readDoc(wordDoc([{ text: 'Mietvertrag\rZwischen Anna und ' }, { text: 'Bert, 東京.\r', wide: true }, { text: 'Grüße\r' }]));
    expect(html).toBe('<p>Mietvertrag</p><p>Zwischen Anna und Bert, 東京.</p><p>Grüße</p>');
  });

  it('shows what a field shows and not its code', () => {
    expect(readDoc(wordDoc([{ text: 'Siehe \x13 HYPERLINK "https://example.org" \x14Beispiel\x15.\r' }]))).toBe('<p>Siehe Beispiel.</p>');
  });

  it('turns markup in the text into text', () => {
    expect(readDoc(wordDoc([{ text: '<script>\r' }]))).toBe('<p>&lt;script&gt;</p>');
  });

  it('turns down a document saved with a password', () => {
    expect(() => readDoc(wordDoc([{ text: 'geheim\r' }], { encrypted: true }))).toThrow();
  });
});

describe('Excel 97 workbooks', () => {
  it('reads strings, whole and broken numbers, formulas and the sheet names', () => {
    const sheets = readXls(xlsBook([
      { name: 'Steuer', rows: [['Posten', 'Betrag'], ['Miete', 9600], ['Strom', 840.5], ['Summe', { f: 10440.5 }], ['Notiz', { f: 'erledigt' }]] },
      { name: 'Leer', rows: [] },
    ]), (n) => `#${n}`);
    expect(sheets.map((s) => s.name)).toEqual(['Steuer', 'Leer']);
    expect(sheets[0]!.rows.map((r) => r.map((c) => c.v))).toEqual([['Posten', 'Betrag'], ['Miete', '#9600'], ['Strom', '#840.5'], ['Summe', '#10440.5'], ['Notiz', 'erledigt']]);
    expect(sheets[0]!.rows[1]![1]!.num).toBe(true);
  });

  it('reads shared strings that run on into CONTINUE records, in one and two bytes a character', () => {
    const long = 'Ein langer Text, der nicht in einen Satz passt. '.repeat(4);
    const sheets = readXls(xlsBook([{ name: 'A', rows: [[long, 'Grüße', 'Ελληνικά', 'kurz']] }], { chunk: 40 }));
    expect(sheets[0]!.rows[0]!.map((c) => c.v)).toEqual([long, 'Grüße', 'Ελληνικά', 'kurz']);
  });

  it('turns down a workbook saved with a password', () => {
    expect(() => readXls(xlsBook([{ name: 'A', rows: [['x']] }], { encrypted: true }))).toThrow();
  });
});

describe('PowerPoint 97 shows', () => {
  it('reads the title and lines of each slide from the current edit', () => {
    const got = readPpt(pptShow([{ title: 'Jahresrückblick', lines: ['Umsatz', 'Pläne'] }, { title: 'Danke', lines: [] }], { stale: [{ title: 'Alt', lines: [] }] }));
    expect(got.slides).toEqual([{ title: 'Jahresrückblick', lines: ['Umsatz', 'Pläne'] }, { title: 'Danke', lines: [] }]);
  });
});
