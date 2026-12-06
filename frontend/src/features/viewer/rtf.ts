// Rich Text Format as paragraphs with bold, italic and underlined words, which is what WordPad and most mail
// programs put in it. Fonts, colours, pictures and the field codes behind links are left out.

interface Run { text: string; b: boolean; i: boolean; u: boolean }
interface State { b: boolean; i: boolean; u: boolean; skip: boolean; uc: number }

// Groups whose text is no part of the document.
const HIDDEN = new Set([
  'fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'object', 'header', 'headerl', 'headerr', 'headerf', 'footer', 'footerl',
  'footerr', 'footerf', 'fldinst', 'themedata', 'colorschememapping', 'datastore', 'latentstyles', 'listtable', 'listoverridetable',
  'rsidtbl', 'generator', 'xmlnstbl', 'filetbl', 'revtbl', 'nonshppict', 'footnote', 'annotation',
]);
// Control words that stand for one character, by its code point.
const SYMBOLS: Record<string, number> = {
  tab: 9, cell: 9, emdash: 0x2014, endash: 0x2013, lquote: 0x2018, rquote: 0x2019, ldblquote: 0x201c, rdblquote: 0x201d,
  bullet: 0x2022, emspace: 0x2003, enspace: 0x2002, qmspace: 0x2005,
};
const CODEPAGES: Record<string, string> = { 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5', 65001: 'utf-8' };

export function readRtf(src: string): string {
  if (!src.startsWith('{\\rtf')) throw new Error('not an RTF file');
  let decoder = new TextDecoder('windows-1252');
  const paras: (Run | 'br')[][] = [];
  let para: (Run | 'br')[] = [];
  let st: State = { b: false, i: false, u: false, skip: false, uc: 1 };
  const stack: State[] = [];
  let bytes: number[] = [];
  // After \uN the next characters are a stand-in for readers without Unicode, and are left out.
  let pendingSkip = 0;

  const put = (text: string) => {
    if (st.skip || !text) return;
    const last = para.at(-1);
    if (last && last !== 'br' && last.b === st.b && last.i === st.i && last.u === st.u) last.text += text;
    else para.push({ text, b: st.b, i: st.i, u: st.u });
  };
  const flush = () => {
    if (bytes.length) put(decoder.decode(Uint8Array.from(bytes)));
    bytes = [];
  };
  const end = () => {
    flush();
    if (!st.skip) paras.push(para);
    para = [];
  };

  for (let k = 0; k < src.length;) {
    const c = src[k]!;
    if (c === '{' || c === '}') {
      flush();
      if (c === '{') stack.push({ ...st });
      else st = stack.pop() ?? st;
      pendingSkip = 0;
      k++;
    } else if (c === '\\') {
      const next = src[k + 1] ?? '';
      if (next === "'") {
        const b = parseInt(src.slice(k + 2, k + 4), 16);
        k += 4;
        if (pendingSkip > 0) pendingSkip--;
        else if (!Number.isNaN(b) && !st.skip) bytes.push(b);
        continue;
      }
      flush();
      if (!/[a-zA-Z]/.test(next)) {
        if (next === '*') st.skip = true;
        else if (next === '~') put(' ');
        else if (next === '_') put('-');
        else if (next === '\\' || next === '{' || next === '}') put(next);
        else if (next === '\n' || next === '\r') end();
        k += 2;
        continue;
      }
      const m = /^([a-zA-Z]+)(-?\d+)? ?/.exec(src.slice(k + 1, k + 40))!;
      const word = m[1]!, arg = m[2] === undefined ? undefined : Number(m[2]);
      k += 1 + m[0].length;
      if (pendingSkip > 0) {
        pendingSkip--;
        continue;
      }
      if (HIDDEN.has(word)) st.skip = true;
      else if (word === 'ansicpg' && arg) {
        try {
          decoder = new TextDecoder(CODEPAGES[arg] ?? `windows-${arg}`);
        } catch {
          decoder = new TextDecoder('windows-1252');
        }
      } else if (word === 'par' || word === 'row' || word === 'page' || word === 'sect') end();
      else if (word === 'line') {
        if (!st.skip) para.push('br');
      } else if (word === 'b') st.b = arg !== 0;
      else if (word === 'i') st.i = arg !== 0;
      else if (word === 'ul') st.u = arg !== 0;
      else if (word === 'ulnone') st.u = false;
      else if (word === 'plain') Object.assign(st, { b: false, i: false, u: false });
      else if (word === 'uc') st.uc = arg ?? 1;
      else if (word === 'u' && arg !== undefined) {
        put(String.fromCharCode(arg < 0 ? arg + 65536 : arg));
        pendingSkip = st.uc;
      } else if (SYMBOLS[word]) put(String.fromCharCode(SYMBOLS[word]));
    } else if (c === '\r' || c === '\n') {
      k++;
    } else {
      if (pendingSkip > 0) pendingSkip--;
      else if (!st.skip) {
        flush();
        put(c);
      }
      k++;
    }
  }
  flush();
  if (para.length) paras.push(para);

  const out = document.createElement('div');
  for (const runs of paras) {
    const p = out.appendChild(document.createElement('p'));
    for (const r of runs) {
      if (r === 'br') {
        p.appendChild(document.createElement('br'));
        continue;
      }
      let at: Node = p;
      for (const [on, tag] of [[r.b, 'b'], [r.i, 'i'], [r.u, 'u']] as const) if (on) at = at.appendChild(document.createElement(tag));
      at.appendChild(document.createTextNode(r.text));
    }
  }
  return out.innerHTML;
}
