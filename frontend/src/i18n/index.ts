// Texts live in de.json and en.json, the global ones here and each feature's beside its code under the feature's name.
// Every other language is one file under locales/ that holds all of them, loaded only once someone picks it.
import { regionLocale as glimRegionLocale } from '@glimstone/core';
import { reactive } from 'vue';
import de from './de.json';
import en from './en.json';
import { LANGUAGES, type LanguageInfo, PSEUDO } from './languages';
import { pseudo } from './pseudo';

export type Table = { [key: string]: string | Table };
export type Loader = () => Promise<Table>;
export { LANGUAGES, type LanguageInfo };

const tables: Record<string, Table> = { de: structuredClone(de), en: structuredClone(en) };
const state = reactive({ lang: 'de', region: '' });
let loaders: Record<string, Loader> = {};
let asked = 0;

// The pseudo languages are offered by the development server only, so a build never shows them.
export const languages = (): LanguageInfo[] => (import.meta.env.DEV ? [...LANGUAGES, ...PSEUDO] : LANGUAGES);
const infoOf = (code: string) => languages().find((l) => l.code === code);
const isPseudo = (code: string) => import.meta.env.DEV && PSEUDO.some((l) => l.code === code);

// Each page hands over how it loads a language file, as the share page needs far fewer texts than the app.
export function useLocales(files: Record<string, () => Promise<unknown>>) {
  loaders = Object.fromEntries(Object.entries(files).map(([path, load]) => [path.match(/([\w-]+)\.json/)![1]!, load as Loader]));
}

const browserTags = (): readonly string[] => (typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language]);
const alias: Record<string, string> = { nb: 'no', nn: 'no' };
const codeOf = (tag: string) => {
  const base = tag.toLowerCase().split('-')[0]!;
  return alias[base] ?? base;
};

// The first language of the browser that the app has, matched on the language alone, and English when there is none.
export function browserLanguage(wanted: readonly string[] = browserTags()): string {
  for (const tag of wanted) {
    const code = codeOf(tag);
    if (LANGUAGES.some((l) => l.code === code)) return code;
  }
  return 'en';
}

export async function setLanguage(code: string) {
  const lang = code && infoOf(code) ? code : browserLanguage();
  const mine = ++asked;
  if (!tables[lang] && loaders[lang]) {
    const table = await loaders[lang]!().catch(() => ({}));
    tables[lang] = table;
  }
  if (mine !== asked) return;
  state.lang = lang;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
    document.documentElement.dir = infoOf(lang)?.rtl ? 'rtl' : 'ltr';
  }
}
export const language = () => state.lang;
export const setRegion = (region: string) => {
  state.region = region;
};

/** The locale a language writes in before a region moves it, such as en-GB for English. */
export const ownLocale = (code = state.lang) => infoOf(code)?.locale ?? code;

// Dates and numbers follow a picked region, else the first browser tag in the app's language that names one,
// so English reads 12/09/2026 in the US and 09/12/2026 in Britain.
export const regionLocale = (lang: string, region: string, wanted: readonly string[] = browserTags()) =>
  glimRegionLocale(ownLocale(lang), region, wanted);
export const locale = () => (isPseudo(state.lang) ? state.lang : regionLocale(state.lang, state.region));

export function addMessages(namespace: string, texts: Partial<Record<'de' | 'en', Table>>) {
  for (const lang of ['de', 'en'] as const) {
    if (texts[lang]) tables[lang]![namespace] = texts[lang]!;
  }
}

const lookup = (table: Table | undefined, key: string) => {
  let at: string | Table | undefined = table;
  for (const part of key.split('.')) at = typeof at === 'object' ? at[part] : undefined;
  return at;
};
// A text a language file leaves empty is not translated yet, and the next language in line speaks for it.
const said = (at: string | Table | undefined) => (typeof at === 'string' && at ? at : undefined);

// German is the source and English the second language, so a gap anywhere falls to English and then to German.
const chain = (lang: string) => (lang === 'de' ? ['de'] : lang === 'en' ? ['en', 'de'] : [lang, 'en', 'de']);

const fill = (text: string, params: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all));
const shown = (text: string) => (isPseudo(state.lang) ? pseudo(text, state.lang) : text);

// A missing key shows itself, so a gap is easy to spot.
export function t(key: string, params: Record<string, string | number> = {}): string {
  for (const lang of chain(state.lang)) {
    const text = said(lookup(tables[lang], key));
    if (text) return fill(shown(text), params);
  }
  return key;
}

// The forms of a counted text in the interface's language, for a part that picks the form itself.
export function forms(key: string): Record<string, string> {
  for (const lang of chain(state.lang)) {
    const found = lookup(tables[lang], key);
    if (typeof found === 'object' && said(found.other)) return Object.fromEntries(Object.entries(found).map(([k, v]) => [k, shown(String(v))]));
  }
  return { other: key };
}

// For labels that must follow a change of language without being registered again.
export const tl = (key: string, params?: Record<string, string | number>) => () => t(key, params);

const rules = new Map<string, Intl.PluralRules>();
const ruleOf = (lang: string) => {
  if (!rules.has(lang)) rules.set(lang, new Intl.PluralRules(infoOf(lang)?.locale ?? lang));
  return rules.get(lang)!;
};

export const num = (n: number) => n.toLocaleString(locale());

// Names sort the way the language orders its letters, and numbers inside a name by their value.
const collators = new Map<string, Intl.Collator>();
const collator = (numeric: boolean) => {
  const key = locale() + numeric;
  if (!collators.has(key)) collators.set(key, new Intl.Collator(locale(), { numeric }));
  return collators.get(key)!;
};
export const byName = (a: string, b: string) => collator(true).compare(a, b);
export const byText = (a: string, b: string) => collator(false).compare(a, b);

// What the server said as a code with parameters, in the interface's language. A code this interface does not know
// gives nothing, and the caller shows the server's own sentence instead. The sign-in's codes reach the API as well,
// through the users' tab, and read the same as on the sign-in's own pages. A share that failed on another server
// reads as the share window explains it.
export function serverText(code?: string, params: Record<string, unknown> = {}): string | undefined {
  const key = code && ['server.' + code, 'signin.errors.' + code, 'share.why.' + code].find((k) => chain(state.lang).some((lang) => lookup(tables[lang], k) !== undefined));
  if (!key) return undefined;
  const { n, ...rest } = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, typeof v === 'number' ? v : String(v)]));
  return typeof n === 'number' && typeof lookup(tables.de, key) === 'object' ? plural(n, key, rest) : t(key, n === undefined ? rest : { n, ...rest });
}

// key names the forms of a counted text, one and other in German, and in every language the forms its plural rules
// ask for. n reaches the text as {n}, written the way the language writes numbers.
export function plural(n: number, key: string, params: Record<string, string | number> = {}): string {
  for (const lang of chain(state.lang)) {
    const forms = lookup(tables[lang], key);
    if (typeof forms !== 'object') continue;
    const text = said(forms[ruleOf(lang).select(n)]) ?? said(forms.other);
    if (text) return fill(shown(text), { n: num(n), ...params });
  }
  return key;
}
