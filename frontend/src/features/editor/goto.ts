// Gehe zu Zeile (Ctrl+G): a line, or a line and a column as 12:5.
import { plural, t } from '@/i18n';
import { houseName } from '@/ui/house/name';
import { checked } from '@/ui/house/scenes';

const parse = (typed: string) => {
  const m = typed.match(/^(\d+)(?:[:,.\s]+(\d+))?$/);
  return m && Number(m[1]) > 0 ? { line: Number(m[1]), col: Number(m[2] || 1) } : null;
};

export function askLine(lines: number, now: number, jump: (line: number, col: number) => void) {
  houseName({
    head: t('editor.gotoHead'), sub: plural(lines, 'editor.gotoSub'), value: String(now), field: 'ce-goto', label: t('editor.gotoField'), kind: 'number',
    verb: t('editor.go'), g: 'IconForward', art: (bad) => checked('gotoline', bad),
    taken: (typed) => {
      const at = parse(typed);
      return !at ? t('editor.gotoNumber') : at.line > lines && plural(lines, 'editor.gotoPast');
    },
    run: (typed) => {
      const at = parse(typed)!;
      jump(at.line, at.col);
    },
  });
}
