// node scripts/flags.ts writes src/i18n/flags.css anew: one rule per flag the language and region lists show. Each
// rule points at the drawing in flag-icons, so Vite ships every flag as its own file and a list loads only what it
// draws. Run it again after a language joins languages.ts.
import { existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { COUNTRIES } from '../src/i18n/countries.ts';
import { LANGUAGES } from '../src/i18n/languages.ts';

const root = resolve(import.meta.dirname, '..');
const drawings = join(root, 'node_modules', 'flag-icons', 'flags', '4x3');
const codes = [...new Set([...LANGUAGES.map((l) => l.flag), ...COUNTRIES.map((c) => c.toLowerCase())])];

const missing = codes.filter((code) => !existsSync(join(drawings, code + '.svg')));
if (missing.length) {
  console.error(`no flag for ${missing.join(', ')}, is flag-icons installed?`);
  process.exit(1);
}
const rules = codes.map((code) => `.fi-${code} { background-image: url("flag-icons/flags/4x3/${code}.svg"); }`);

const head = `/* Written by scripts/flags.ts from flag-icons (MIT). */
.fi { display: inline-block; flex: none; width: 1.25em; height: 1em; background: center / contain no-repeat; }
`;
writeFileSync(join(root, 'src', 'i18n', 'flags.css'), head + rules.join('\n') + '\n');
console.log(`wrote ${codes.length} flags to src/i18n/flags.css`);
