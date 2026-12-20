// The list's columns. Which ones show, in what order and how wide is a pref of the folder, or the general one. The
// general columns come from fs/list; the others need the server to read inside the files and arrive through fs/meta
// for the rows on screen.
import { fmtCount, fmtListDate, fmtSize } from '@/core/format';
import { ext } from '@/core/glyphs';
import { prefs, setPref } from '@/core/prefs';
import { byName, t } from '@/i18n';
import { shell } from '@/shell/state';
import { type Comparer, type Entry, isHidden, type MetaValue } from './entries';
import { decimals, metaWord } from './metaText';
import { parent, split } from './paths';

// How a value from fs/meta is written: a byte count, a time in milliseconds, seconds of play, a figure with or
// without thousands separators, stars out of five, a yes or no, a code for a word, text with a decimal point, or text
// as it comes.
export type Fmt = 'size' | 'date' | 'duration' | 'int' | 'num' | 'kbps' | 'stars' | 'bool' | 'word' | 'decimal' | 'text';

export interface Column {
  id: string;
  group: string;
  // Further groups the column picker lists it under, as Explorer shows a song's length with the songs and the films.
  also?: string[];
  width: string;
  min?: number;
  r?: boolean;
  mono?: boolean;
  fixed?: boolean;
  sort?: string;
  // Read through fs/meta rather than from the listing.
  meta?: Fmt;
  num?: (k: Entry) => number;
  value: (k: Entry, path: string) => string;
}

export const COLUMN_GROUPS: [id: string, glyph: string][] = [
  ['general', 'IconFile'], ['storage', 'IconDatabase'], ['rights', 'IconKey'], ['media', 'IconFileImage'], ['video', 'IconFileVideo'],
  ['music', 'IconFileAudio'], ['photos', 'IconFileRaw'], ['documents', 'IconFileDoc'], ['mails', 'IconMail'], ['archives', 'IconArchive'],
  ['images', 'IconDisc'], ['programs', 'IconFileProgram'], ['checksum', 'IconHash'],
];

const RIGHTS = (mode = '0664') => [...mode.slice(-3)].map((d) => ['---', '--x', '-w-', '-wx', 'r--', 'r-x', 'rw-', 'rwx'][+d]).join('');
const MIME: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', gif: 'image/gif',
  mkv: 'video/x-matroska', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
  mp3: 'audio/mpeg', flac: 'audio/flac', ogg: 'audio/ogg', wav: 'audio/wav',
  zip: 'application/zip', '7z': 'application/x-7z-compressed', rar: 'application/vnd.rar', tar: 'application/x-tar', gz: 'application/gzip', zst: 'application/zstd',
  iso: 'application/x-iso9660-image', pdf: 'application/pdf', odt: 'application/vnd.oasis.opendocument.text',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  md: 'text/markdown', txt: 'text/plain', log: 'text/plain', json: 'application/json', xml: 'application/xml', yml: 'application/yaml', yaml: 'application/yaml',
  sh: 'application/x-sh', js: 'text/javascript', ts: 'text/typescript', go: 'text/x-go',
};
const KIND_KEY: Record<string, string> = { img: 'image', video: 'video', audio: 'music', arch: 'archive', disk: 'disk', pdf: 'document', office: 'document', text: 'text', code: 'code' };

export const mmss = (s: number) => `${Math.floor(s / 3600) ? Math.floor(s / 3600) + ':' : ''}${String(Math.floor(s / 60) % 60).padStart(Math.floor(s / 3600) ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`;

export function fmtMeta(v: MetaValue | undefined, fmt: Fmt, id = ''): string {
  if (v == null || v === '') return '';
  if (typeof v === 'boolean') return t(v ? 'files.yes' : 'files.no');
  if (typeof v === 'string') return fmt === 'word' ? metaWord(id, v) : fmt === 'decimal' ? decimals(v) : v;
  switch (fmt) {
    case 'size': return fmtSize(v);
    case 'date': return fmtListDate(v);
    case 'duration': return mmss(v);
    case 'int': return fmtCount(v);
    case 'kbps': return `${fmtCount(v)} kBit/s`;
    case 'stars': return '★'.repeat(v) + (v % 1 ? '⯪' : '') + '☆'.repeat(5 - Math.ceil(v));
    default: return String(v);
  }
}

const meta = (k: Entry, id: string) => k.meta?.[id];
const metaNum = (id: string) => (k: Entry) => { const v = meta(k, id); return typeof v === 'number' ? v : -1; };
const blocks = (k: Entry) => Math.ceil((k.size || 0) / 512);
const diskSize = (k: Entry) => Math.ceil((k.size || 0) / 4096) * 4096;

type Def = Omit<Column, 'group' | 'value'> & { value?: Column['value'] };
const general: Def[] = [
  // The name gives way first, down to a few letters, so the default columns fit a panel beside the sidebar and the preview pane.
  { id: 'name', width: 'minmax(0, 1fr)', min: 7, sort: 'name', fixed: true, value: (k) => k.name },
  { id: 'size', width: '6.5rem', r: true, sort: 'size', value: (k) => (k.dir ? (prefs.folderSizes ? (k.sizeUnknown ? '' : fmtSize(k.size) || '0 B') : t('files.objShort', { n: k.items ?? 0 })) : fmtSize(k.size)) },
  { id: 'modified', width: '7.5rem', r: true, sort: 'time', value: (k) => fmtListDate(k.time) },
  { id: 'created', width: '7.5rem', r: true, num: (k) => k.btime ?? -1, value: (k) => (k.btime == null ? '' : fmtListDate(k.btime)) },
  { id: 'accessed', width: '7.5rem', r: true, meta: 'date', num: metaNum('accessed') },
  { id: 'type', width: '8.5rem', sort: 'type', value: (k) => (k.dir ? t('kinds.folder') : k.link || k.shortcut ? t('kinds.link') : ext(k.name) ? t(`types.${k.kind}`) : t('types.file')) },
  { id: 'ext', width: '5rem', value: (k) => (k.dir ? '' : ext(k.name)) },
  { id: 'items', width: '5.5rem', r: true, num: (k) => (k.dir ? k.items ?? 0 : -1), value: (k) => (k.dir ? String(k.items ?? '') : '') },
  { id: 'path', width: '11rem', value: (_k, path) => path },
  { id: 'link', width: '11rem', value: (k) => k.link || k.shortcut?.target || '' },
  { id: 'disksize', width: '7rem', r: true, num: (k) => (k.dir ? -1 : diskSize(k)), value: (k) => (k.dir ? '' : fmtSize(diskSize(k)) || '0 B') },
  { id: 'kind', width: '6.5rem', value: (k) => t(`groups.${k.dir ? 'folder' : KIND_KEY[k.kind] || 'other'}`) },
  { id: 'mime', width: '10rem', mono: true, value: (k) => (k.dir ? 'inode/directory' : MIME[ext(k.name)] || 'application/octet-stream') },
  { id: 'attributes', width: '5rem', mono: true, value: (k) => k.attrs ?? [isHidden(k) ? 'H' : '', k.system ? 'S' : '', k.link ? 'L' : '', +(k.mode || '0664').slice(-3)[0]! < 6 ? 'R' : ''].join('') },
  { id: 'statchange', width: '7.5rem', r: true, meta: 'date', num: metaNum('statchange') },
];
const storage: Def[] = [
  { id: 'disk', width: '6rem', meta: 'text' },
  { id: 'share', width: '7rem', value: (k, path) => (path.startsWith('/mnt/user/') ? split(path)[2]! : path === '/mnt/user' && k.dir ? k.name : '') },
  { id: 'hardlinks', width: '5.5rem', r: true, num: (k) => k.nlink ?? -1, value: (k) => (k.nlink == null ? '' : String(k.nlink)) },
  { id: 'inode', width: '6.5rem', r: true, mono: true, num: (k) => k.ino ?? -1, value: (k) => (k.ino == null ? '' : String(k.ino)) },
  { id: 'blocks', width: '5.5rem', r: true, num: (k) => (k.dir ? -1 : blocks(k)), value: (k) => (k.dir ? '' : String(blocks(k))) },
];
const rights: Def[] = [
  { id: 'owner', width: '6rem', value: (k) => k.owner || 'nobody' },
  { id: 'group', width: '6rem', value: (k) => k.group || 'users' },
  { id: 'rights', width: '7rem', mono: true, value: (k) => (k.dir ? 'd' : '-') + RIGHTS(k.mode) },
  { id: 'octal', width: '4.5rem', mono: true, value: (k) => (k.mode || '0664').slice(-3) },
  { id: 'uid', width: '4rem', r: true, mono: true, value: (k) => (k.uid == null ? '' : String(k.uid)) },
  { id: 'gid', width: '4rem', r: true, mono: true, value: (k) => (k.gid == null ? '' : String(k.gid)) },
  { id: 'special', width: '6.5rem', value: (k) => specialOf(k.mode) },
];
const media: Def[] = [{ id: 'dimensions', width: '7.5rem', r: true, meta: 'text' }];
const video: Def[] = [
  { id: 'duration', also: ['music'], width: '5.5rem', r: true, meta: 'duration', num: metaNum('duration') },
  { id: 'vcodec', width: '6rem', meta: 'text' }, { id: 'acodec', width: '6rem', meta: 'text' },
  { id: 'framerate', width: '5.5rem', r: true, meta: 'decimal' }, { id: 'vbitrate', width: '6.5rem', r: true, meta: 'kbps', num: metaNum('vbitrate') },
  { id: 'aspect', width: '6rem', r: true, meta: 'decimal' }, { id: 'hdr', width: '5.5rem', meta: 'text' },
  { id: 'audiotracks', width: '8rem', meta: 'word' }, { id: 'subtitles', width: '7rem', meta: 'word' },
  { id: 'season', width: '4.5rem', r: true, meta: 'num', num: metaNum('season') }, { id: 'episode', width: '4.5rem', r: true, meta: 'num', num: metaNum('episode') },
  { id: 'director', width: '8rem', meta: 'text' }, { id: 'producer', width: '8rem', meta: 'text' }, { id: 'studio', width: '8rem', meta: 'text' },
  { id: 'released', width: '7.5rem', r: true, meta: 'date', num: metaNum('released') },
  { id: 'bitrate', width: '7rem', r: true, meta: 'kbps', num: metaNum('bitrate') }, { id: 'chapters', width: '5rem', meta: 'bool' },
  { id: 'videotracks', width: '5.5rem', r: true, meta: 'num', num: metaNum('videotracks') },
  { id: 'spherical', width: '5rem', meta: 'bool' }, { id: 'stereo3d', width: '4rem', meta: 'bool' },
];
const music: Def[] = [
  { id: 'artist', width: '8rem', meta: 'text' }, { id: 'album', width: '8rem', meta: 'text' }, { id: 'title', also: ['photos'], width: '9rem', meta: 'text' },
  { id: 'albumartist', width: '8rem', meta: 'text' }, { id: 'track', width: '3.5rem', r: true, meta: 'num', num: metaNum('track') },
  { id: 'year', width: '4rem', r: true, meta: 'num' }, { id: 'genre', width: '6.5rem', meta: 'text' }, { id: 'composer', width: '8rem', meta: 'text' },
  { id: 'rating', also: ['photos'], width: '6.5rem', meta: 'stars', num: metaNum('rating') },
  { id: 'abitrate', width: '6rem', r: true, meta: 'text' }, { id: 'samplerate', width: '6rem', r: true, meta: 'decimal' }, { id: 'channels', width: '5rem', meta: 'word' },
  { id: 'disc', width: '4rem', r: true, meta: 'text' }, { id: 'bpm', width: '4rem', r: true, meta: 'num', num: metaNum('bpm') },
  { id: 'bitdepth', width: '5rem', r: true, meta: 'text' }, { id: 'conductor', width: '8rem', meta: 'text' }, { id: 'lyricist', width: '8rem', meta: 'text' },
  { id: 'label', width: '7rem', meta: 'text' }, { id: 'compilation', width: '6rem', meta: 'bool' },
  { id: 'comment', also: ['photos', 'documents'], width: '9rem', meta: 'text' },
  { id: 'copyright', also: ['photos', 'programs'], width: '9rem', meta: 'text' },
  { id: 'initialkey', width: '4.5rem', meta: 'text' }, { id: 'mood', width: '6rem', meta: 'text' }, { id: 'encodedby', width: '7rem', meta: 'text' },
];
const photos: Def[] = [
  { id: 'camera', width: '8rem', meta: 'text' }, { id: 'taken', width: '7.5rem', r: true, meta: 'date', num: metaNum('taken') },
  { id: 'make', width: '7rem', meta: 'text' }, { id: 'lens', width: '9rem', meta: 'text' }, { id: 'focal', width: '5.5rem', r: true, meta: 'decimal' },
  { id: 'aperture', width: '4.5rem', r: true, meta: 'decimal' }, { id: 'exposure', width: '6rem', r: true, meta: 'decimal' },
  { id: 'iso', width: '4.5rem', r: true, meta: 'num', num: metaNum('iso') }, { id: 'flash', width: '6rem', meta: 'word' }, { id: 'place', width: '8rem', meta: 'text' },
  { id: 'orientation', width: '6rem', meta: 'word' }, { id: 'depth', width: '5rem', r: true, meta: 'text' }, { id: 'dpi', width: '5.5rem', r: true, meta: 'text' },
  { id: 'keywords', also: ['documents'], width: '9rem', meta: 'text' }, { id: 'exposurebias', width: '5.5rem', r: true, meta: 'decimal' },
  { id: 'exposureprogram', width: '8rem', meta: 'word' }, { id: 'metering', width: '7rem', meta: 'word' }, { id: 'whitebalance', width: '6.5rem', meta: 'word' },
  { id: 'focal35', width: '6rem', r: true, meta: 'decimal' }, { id: 'lensmake', width: '7rem', meta: 'text' },
  { id: 'maxaperture', width: '5.5rem', r: true, meta: 'decimal' }, { id: 'distance', width: '6rem', r: true, meta: 'decimal' },
  { id: 'lightsource', width: '7rem', meta: 'word' }, { id: 'exifversion', width: '5rem', r: true, meta: 'text' },
];
const documents: Def[] = [
  { id: 'pages', width: '4.5rem', r: true, meta: 'num', num: metaNum('pages') },
  { id: 'author', also: ['photos'], width: '7rem', meta: 'text' }, { id: 'lastauthor', width: '8rem', meta: 'text' }, { id: 'doctitle', width: '9rem', meta: 'text' },
  { id: 'subject', also: ['photos', 'mails'], width: '8rem', meta: 'text' }, { id: 'words', width: '5rem', r: true, meta: 'int', num: metaNum('words') },
  { id: 'lines', width: '5rem', r: true, meta: 'int', num: metaNum('lines') }, { id: 'encoding', width: '6.5rem', meta: 'text' },
  { id: 'app', also: ['photos'], width: '8rem', meta: 'text' }, { id: 'encrypted', width: '5.5rem', meta: 'bool' },
  { id: 'categories', width: '7rem', meta: 'text' }, { id: 'company', width: '7rem', meta: 'text' }, { id: 'manager', width: '7rem', meta: 'text' },
  { id: 'contentcreated', width: '7.5rem', r: true, meta: 'date', num: metaNum('contentcreated') },
  { id: 'lastsaved', width: '7.5rem', r: true, meta: 'date', num: metaNum('lastsaved') },
  { id: 'printed', width: '7.5rem', r: true, meta: 'date', num: metaNum('printed') },
  { id: 'edittime', width: '6rem', r: true, meta: 'duration', num: metaNum('edittime') },
  { id: 'slides', width: '4.5rem', r: true, meta: 'num', num: metaNum('slides') }, { id: 'revision', width: '4.5rem', r: true, meta: 'num', num: metaNum('revision') },
  { id: 'language', width: '5.5rem', meta: 'text' }, { id: 'template', width: '8rem', meta: 'text' },
];
const mails: Def[] = [
  { id: 'sender', width: '9rem', meta: 'text' }, { id: 'recipients', width: '9rem', meta: 'text' }, { id: 'cc', width: '8rem', meta: 'text' },
  { id: 'sent', width: '7.5rem', r: true, meta: 'date', num: metaNum('sent') }, { id: 'received', width: '7.5rem', r: true, meta: 'date', num: metaNum('received') },
  { id: 'attachments', width: '5rem', r: true, meta: 'num', num: metaNum('attachments') }, { id: 'importance', width: '6rem', meta: 'word' },
];
const archives: Def[] = [
  { id: 'unpacked', width: '7rem', r: true, meta: 'size', num: metaNum('unpacked') }, { id: 'ratio', width: '6rem', r: true, meta: 'text' },
  { id: 'entries', width: '6rem', r: true, meta: 'num', num: metaNum('entries') }, { id: 'method', width: '6.5rem', meta: 'word' },
  { id: 'archcrypt', width: '6rem', meta: 'bool' },
];
const images: Def[] = [{ id: 'fs', width: '6rem', meta: 'text' }, { id: 'volume', width: '9rem', mono: true, meta: 'text' }, { id: 'bootable', width: '5.5rem', meta: 'bool' }];
const programs: Def[] = [
  { id: 'version', width: '5.5rem', r: true, meta: 'text' }, { id: 'vendor', width: '8rem', meta: 'text' },
  { id: 'arch', width: '6rem', meta: 'word' }, { id: 'signed', width: '5rem', meta: 'bool' },
  { id: 'description', width: '9rem', meta: 'text' }, { id: 'product', width: '9rem', meta: 'text' },
  { id: 'productversion', width: '6.5rem', r: true, meta: 'text' }, { id: 'origname', width: '9rem', meta: 'text' },
];
const checksum: Def[] = [
  { id: 'sha256', width: '9rem', mono: true, meta: 'text' }, { id: 'crc32', width: '6rem', mono: true, meta: 'text' },
  { id: 'md5', width: '9rem', mono: true, meta: 'text' }, { id: 'sha1', width: '9rem', mono: true, meta: 'text' },
];

// The sticky, setgid and setuid bits stand in the fourth digit from the end of the mode.
function specialOf(mode = '0664') {
  const bits = mode.length > 3 ? +mode.slice(-4, -3) : 0;
  return [bits & 1 ? 'Sticky' : '', bits & 2 ? 'SGID' : '', bits & 4 ? 'SUID' : ''].filter(Boolean).join(', ');
}

const byGroup: Record<string, Def[]> = { general, storage, rights, media, video, music, photos, documents, mails, archives, images, programs, checksum };
export const COLUMNS: Column[] = Object.entries(byGroup).flatMap(([group, defs]) => defs.map((d) => ({
  ...d,
  group,
  value: d.value ?? ((k: Entry) => fmtMeta(meta(k, d.id), d.meta!, d.id)),
})));
export const COL: Record<string, Column> = Object.fromEntries(COLUMNS.map((c) => [c.id, c]));
// A group lists its own columns first and then those it shares with other groups.
export const columnsOf = (group: string) => [...COLUMNS.filter((c) => c.group === group), ...COLUMNS.filter((c) => c.also?.includes(group))];
export const DEFAULT_COLUMNS = ['name', 'size', 'modified'];
export const columnLabel = (id: string) => t(`columns.${id}`);

const narrow = () => shell.width <= 760;
const NARROWEST = 2.5;
const fills = (id: string) => COL[id]!.width.includes('fr');
const quarter = (rem: number) => Math.round(rem * 4) / 4;

export interface ColumnSet { columns: string[]; widths?: Record<string, number> }

// A folder without a set of its own takes that of the nearest folder above with one, as Explorer passes a folder's
// columns on to its subfolders, and the general one where no folder above has any.
export function columnSetOf(path: string): ColumnSet {
  for (let p = path; ; p = parent(p)) {
    const own = prefs.folderColumns?.[p];
    if (own) return own;
    if (p === '/') return { columns: prefs.columns, widths: prefs.colWidths };
  }
}

export const Columns = {
  // The name is always there, wherever it stands: the row's glyph, the rename field and the type-ahead hang on it.
  shown(path: string) {
    const ids = (columnSetOf(path).columns || DEFAULT_COLUMNS).filter((id) => COL[id]);
    return ids.includes('name') ? ids : ['name', ...ids];
  },
  // A phone has room for the name and the size; the chosen columns stay as they are for wider screens.
  visible: (path: string) => (narrow() ? Columns.shown(path).filter((id) => id === 'name' || id === 'size') : Columns.shown(path)),
  widths: (path: string) => columnSetOf(path).widths ?? {},
  width(path: string, id: string) {
    const w = Columns.widths(path)[id];
    return w && !(narrow() && fills(id)) ? `${w}rem` : COL[id]!.width;
  },
  // A name with a width of its own stops filling, and the rest of the row stays empty behind the last column, as in
  // Explorer.
  template: (path: string) => Columns.visible(path).map((id) => Columns.width(path, id)).join(' '),
  // Every row is its own grid, so they line up only when all share one width; below it the list scrolls sideways.
  minWidth: (path: string) => {
    if (narrow()) return '0';
    const ids = Columns.visible(path), widths = Columns.widths(path);
    return `${ids.reduce((a, id) => a + (widths[id] || COL[id]!.min || parseFloat(Columns.width(path, id))), 0) + (ids.length - 1) + 1}rem`;
  },
  // Dragging the line between two columns moves just that line, from widths in rem taken when the drag began: one
  // column gains what the other gives up. The line after the name widens or narrows the name alone, since a long
  // name needs more room than its neighbour has to give. The line behind the last column moves that column's end, and
  // the name keeps the width it has, or it would fill the room again and hold the line where it was.
  lineMoved(path: string, left: string, right: string | undefined, start: Record<string, number>, by: number): Record<string, number> {
    const widths = { ...Columns.widths(path) };
    if (fills(left)) return { ...widths, [left]: quarter(Math.max(start[left]! + by, Math.min(start[left]!, COL[left]!.min!))) };
    by = Math.max(by, NARROWEST - start[left]!);
    if (!right) return { ...widths, ...(narrow() ? {} : { name: quarter(start.name!) }), [left]: quarter(start[left]! + by) };
    if (!fills(right)) by = Math.min(by, start[right]! - NARROWEST);
    widths[left] = quarter(start[left]! + by);
    if (!fills(right)) widths[right] = quarter(start[right]! - by);
    return widths;
  },
  // The width in rem that shows content this wide in full.
  fitted: (rem: number) => Math.max(NARROWEST, Math.ceil(rem * 4) / 4),
  // A header dragged over another takes that one's place.
  moved(path: string, id: string, over: string): string[] {
    const order = Columns.shown(path);
    order.splice(order.indexOf(over), 0, order.splice(order.indexOf(id), 1)[0]!);
    return order;
  },
  sortKey: (c: Column) => c.sort || c.id,
  // Any change gives the folder a set of its own, starting from the one it had. A drag changes it live and saves it
  // once the pointer lets go.
  put(path: string, change: Partial<ColumnSet>, save = true) {
    prefs.folderColumns = { ...prefs.folderColumns, [path]: { columns: Columns.shown(path), widths: Columns.widths(path), ...change } };
    if (save) setPref('folderColumns', prefs.folderColumns);
  },
  own: (path: string) => !!prefs.folderColumns?.[path],
  inherit(path: string) {
    const { [path]: _, ...rest } = prefs.folderColumns ?? {};
    setPref('folderColumns', rest);
  },
  // The folder keeps its set and every folder below gives up its own, so all of them show the same columns.
  forTree(path: string) {
    const below = path === '/' ? '/' : `${path}/`;
    const kept = Object.entries(prefs.folderColumns ?? {}).filter(([p]) => !p.startsWith(below));
    prefs.folderColumns = { ...Object.fromEntries(kept), [path]: columnSetOf(path) };
    setPref('folderColumns', prefs.folderColumns);
  },
  forAll(path: string) {
    const { columns, widths } = columnSetOf(path);
    prefs.columns = columns;
    prefs.colWidths = widths ?? {};
    setPref('folderColumns', {});
  },
  reset() {
    prefs.columns = [...DEFAULT_COLUMNS];
    prefs.colWidths = {};
    setPref('folderColumns', {});
  },
  toggle(path: string, id: string) {
    const cur = Columns.shown(path);
    if (COL[id]!.fixed) return;
    Columns.put(path, { columns: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] });
  },
  // Sorting by any column: the four classic keys keep their own comparers, the rest compare numbers or text.
  comparer(sort: string): Comparer | null {
    const c = COLUMNS.find((x) => x.id === sort || x.sort === sort);
    if (!c || ['name', 'size', 'time', 'type'].includes(sort)) return null;
    if (c.num) return (a, b) => c.num!(a) - c.num!(b);
    return (a, b) => byName(String(c.value(a, '')), String(c.value(b, '')));
  },
  // The fs/meta columns the panel has to ask for: the visible ones and the one it sorts by.
  metaWanted: (path: string, sort: string, extra: string[] = []) => [...new Set([...Columns.visible(path), sort, ...extra])].filter((id) => COL[id]?.meta),
};
