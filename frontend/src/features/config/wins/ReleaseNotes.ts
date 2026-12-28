// One release's notes, read as the part of Markdown they are written in: headings, bullets, rules and paragraphs, with
// bold, code and links inside. Everything is built as text nodes, so nothing in a note reaches the page as markup.
import { type FunctionalComponent, h, type VNode, type VNodeChild } from 'vue';

// Only these become links, so a javascript: address in a note stays text.
const safeHref = (url: string) => (/^(https?:|mailto:)/i.test(url.trim()) ? url.trim() : null);

function inline(text: string): VNodeChild[] {
  const out: VNodeChild[] = [];
  const re = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*(.+?)\*\*|`([^`]+)`/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) {
      const href = safeHref(m[2]!);
      out.push(href ? h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, m[1]) : m[1]);
    } else if (m[3] !== undefined) out.push(h('strong', inline(m[3])));
    else out.push(h('code', m[4]));
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function blocks(body: string): VNode[] {
  const out: VNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) out.push(h('ul', list.map((item) => h('li', inline(item)))));
    list = [];
  };
  for (const raw of body.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim();
    const bullet = /^[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      list.push(bullet[1]!);
      continue;
    }
    flush();
    if (!line) continue;
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (/^([-*_])\1{2,}$/.test(line)) out.push(h('hr'));
    else if (heading) out.push(h(heading[1]!.length <= 2 ? 'h4' : 'h5', inline(heading[2]!)));
    else out.push(h('p', inline(line)));
  }
  flush();
  return out;
}

export const ReleaseNotes: FunctionalComponent<{ body: string }> = ({ body }) => h('div', { class: 'a-notes' }, blocks(body));
ReleaseNotes.props = ['body'];
