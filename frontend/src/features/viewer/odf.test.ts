import { describe, expect, it } from 'vitest';
import { odf } from '../../../../testing/generate/legacy.mjs';
import { readOdp, readOds, readOdt } from './odf';

const bold = '<style:style style:name="T1" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>'
  + '<style:style style:name="T2" style:family="text"><style:text-properties fo:font-style="italic"/></style:style>';

describe('OpenDocument text', () => {
  it('keeps headings, paragraphs, bold and italic words, lists and tables', () => {
    const html = readOdt(odf('text', [
      '<text:h text:outline-level="1">Mietvertrag</text:h>',
      '<text:p>Zwischen <text:span text:style-name="T1">Anna</text:span> und<text:s text:c="2"/><text:span text:style-name="T2">Bert</text:span>.<text:line-break/>Wien</text:p>',
      '<text:list><text:list-item><text:p>Erstens</text:p></text:list-item><text:list-item><text:p>Zweitens</text:p></text:list-item></text:list>',
      '<table:table><table:table-row><table:table-cell><text:p>Miete</text:p></table:table-cell><table:table-cell><text:p>800 &amp; mehr</text:p></table:table-cell></table:table-row></table:table>',
    ].join(''), { styles: bold }));
    expect(html).toBe('<h1>Mietvertrag</h1><p>Zwischen <b>Anna</b> und  <i>Bert</i>.<br>Wien</p><ul><li><p>Erstens</p></li><li><p>Zweitens</p></li></ul>'
      + '<table><tbody><tr><td><p>Miete</p></td><td><p>800 &amp; mehr</p></td></tr></tbody></table>');
  });

  it('turns markup in the text into text', () => {
    expect(readOdt(odf('text', '<text:p>&lt;script&gt;alert(1)&lt;/script&gt;</text:p>'))).toBe('<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>');
  });
});

describe('OpenDocument spreadsheets', () => {
  it('reads cells, numbers, repeats and formulas of every sheet', () => {
    const sheets = readOds(odf('spreadsheet', [
      '<table:table table:name="Steuer 2025">',
      '<table:table-row><table:table-cell office:value-type="string"><text:p>Posten</text:p></table:table-cell><table:table-cell office:value-type="string"><text:p>Betrag</text:p></table:table-cell></table:table-row>',
      '<table:table-row table:number-rows-repeated="2"><table:table-cell office:value-type="string"><text:p>Miete</text:p></table:table-cell><table:table-cell office:value-type="float" office:value="9600"><text:p>9.600</text:p></table:table-cell></table:table-row>',
      '<table:table-row><table:table-cell table:number-columns-repeated="2"/><table:table-cell table:formula="of:=SUM([.B2:.B3])" office:value-type="float" office:value="19200"><text:p>19200</text:p></table:table-cell><table:table-cell table:number-columns-repeated="16380"/></table:table-row>',
      '<table:table-row table:number-rows-repeated="1048570"><table:table-cell table:number-columns-repeated="16384"/></table:table-row>',
      '</table:table><table:table table:name="Leer"/>',
    ].join('')), (n) => `#${n}`);
    expect(sheets.map((s) => s.name)).toEqual(['Steuer 2025', 'Leer']);
    const rows = sheets[0]!.rows;
    expect(rows.length).toBe(4);
    expect(rows.map((r) => r.map((c) => c?.v ?? ''))).toEqual([['Posten', 'Betrag'], ['Miete', '#9600'], ['Miete', '#9600'], ['', '', '#19200']]);
    expect(rows[1]![1]!.num).toBe(true);
    expect(rows[3]![2]!.f).toBe('=SUM(B2:B3)');
  });
});

describe('OpenDocument presentations', () => {
  it('reads the title and lines of each slide and the thumbnail', () => {
    const picture = Uint8Array.of(0x89, 0x50, 0x4e, 0x47);
    const got = readOdp(odf('presentation', [
      '<draw:page draw:name="1"><draw:frame presentation:class="title"><draw:text-box><text:p>Jahresrückblick</text:p></draw:text-box></draw:frame>',
      '<draw:frame presentation:class="outline"><draw:text-box><text:list><text:list-item><text:p>Umsatz</text:p></text:list-item><text:list-item><text:p>Pläne</text:p></text:list-item></text:list></draw:text-box></draw:frame></draw:page>',
      '<draw:page draw:name="2"><draw:frame><draw:text-box><text:p>Danke</text:p></draw:text-box></draw:frame></draw:page>',
    ].join(''), { thumbnail: picture }));
    expect(got.slides).toEqual([{ title: 'Jahresrückblick', lines: ['Umsatz', 'Pläne'] }, { title: 'Danke', lines: [] }]);
    expect([...got.thumbnail!]).toEqual([...picture]);
  });
});
