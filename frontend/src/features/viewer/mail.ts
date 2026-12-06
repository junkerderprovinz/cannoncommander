// A mail as the viewer shows it: its headers, its text or HTML, and the names of its attachments. readEml reads the
// MIME text mail programs save, readMsg the compound file Outlook saves.
import { readCfb } from './cfb';

export interface Mail {
  subject: string;
  from: string;
  to: string;
  cc: string;
  date?: Date;
  text?: string;
  html?: string;
  files: string[];
}

const latin1 = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return s;
};
const bytesOf = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);

function decode(b: Uint8Array, charset = 'utf-8') {
  try {
    return new TextDecoder(charset.trim().toLowerCase() || 'utf-8').decode(b);
  } catch {
    return new TextDecoder('utf-8').decode(b);
  }
}

const quotedPrintable = (s: string) => bytesOf(s.replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))));
const base64 = (s: string) => bytesOf(atob(s.replace(/[^A-Za-z0-9+/=]/g, '')));

// RFC 2047's =?charset?B|Q?text?= words, which may sit next to each other with only space between them.
function words(s: string) {
  return s.replace(/\?=\s+=\?/g, '?==?').replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, cs: string, how: string, text: string) =>
    decode(how.toUpperCase() === 'B' ? base64(text) : quotedPrintable(text.replace(/_/g, ' ')), cs.split('*')[0]));
}

interface Part { headers: Map<string, string>; body: string }

function part(raw: string): Part {
  const cut = raw.search(/\r?\n\r?\n/);
  const head = cut < 0 ? raw : raw.slice(0, cut);
  const body = cut < 0 ? '' : raw.slice(cut).replace(/^\r?\n\r?\n/, '');
  const headers = new Map<string, string>();
  for (const line of head.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) headers.set(line.slice(0, i).trim().toLowerCase(), line.slice(i + 1).trim());
  }
  return { headers, body };
}

// The value of a header and its parameters, such as text/plain and its charset.
function params(value = '') {
  const [main, ...rest] = value.split(';');
  const p = new Map<string, string>();
  for (const r of rest) {
    const i = r.indexOf('=');
    if (i > 0) p.set(r.slice(0, i).trim().toLowerCase().replace(/\*$/, ''), r.slice(i + 1).trim().replace(/^"|"$/g, ''));
  }
  return { main: main!.trim().toLowerCase(), p };
}

export function readEml(data: Uint8Array): Mail {
  const top = part(latin1(data));
  const header = (k: string) => words(decode(bytesOf(top.headers.get(k) ?? ''))).replace(/\s+/g, ' ').trim();
  const date = top.headers.get('date');
  const mail: Mail = { subject: header('subject'), from: header('from'), to: header('to'), cc: header('cc'), files: [] };
  if (date && !Number.isNaN(Date.parse(date))) mail.date = new Date(date);
  (function walk(p: Part, depth: number) {
    const type = params(p.headers.get('content-type') ?? 'text/plain');
    const disposition = params(p.headers.get('content-disposition'));
    const boundary = type.p.get('boundary');
    if (type.main.startsWith('multipart/') && boundary && depth < 10) {
      const pieces = p.body.split(new RegExp(`\\r?\\n?--${boundary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:--)?[ \\t]*(?:\\r?\\n|$)`));
      for (const piece of pieces.slice(1)) if (piece.trim()) walk(part(piece), depth + 1);
      return;
    }
    const name = disposition.p.get('filename') ?? type.p.get('name');
    if (name || disposition.main === 'attachment') {
      mail.files.push(words(name ?? ''));
      return;
    }
    const enc = (p.headers.get('content-transfer-encoding') ?? '').toLowerCase();
    const raw = enc === 'base64' ? base64(p.body) : enc === 'quoted-printable' ? quotedPrintable(p.body) : bytesOf(p.body);
    const text = decode(raw, type.p.get('charset')).replace(/\r?\n$/, '');
    if (type.main === 'text/html') mail.html ??= text;
    else if (type.main === 'text/plain') mail.text ??= text;
  })(top, 0);
  return mail;
}

// Outlook keeps each property in a stream named after its id and type: 001F is UTF-16, 001E the message's code page,
// 0102 bytes. Fixed size properties such as the sending time sit together in __properties_version1.0.
export function readMsg(data: Uint8Array): Mail {
  const streams = readCfb(data);
  const prop = (id: string, dir = '') => {
    const wide = streams.get(`${dir}__substg1.0_${id}001F`);
    if (wide) return new TextDecoder('utf-16le').decode(wide).replace(/\0+$/, '');
    const narrow = streams.get(`${dir}__substg1.0_${id}001E`);
    return narrow ? decode(narrow, 'windows-1252').replace(/\0+$/, '') : '';
  };
  const name = prop('0C1A'), email = prop('5D01') || prop('0C1F');
  const mail: Mail = {
    subject: prop('0037'), from: name && email && name !== email ? `${name} <${email}>` : name || email, to: prop('0E04'), cc: prop('0E03'), files: [],
  };
  const fixed = streams.get('__properties_version1.0');
  if (fixed) {
    const v = new DataView(fixed.buffer, fixed.byteOffset, fixed.byteLength);
    for (let o = 32; o + 16 <= fixed.length; o += 16) {
      const tag = v.getUint32(o, true);
      if (tag === 0x00390040 || (tag === 0x0e060040 && !mail.date)) {
        mail.date = new Date(Number(v.getBigUint64(o + 8, true) / 10000n - 11644473600000n));
      }
    }
  }
  const text = prop('1000');
  if (text) mail.text = text;
  const html = streams.get('__substg1.0_10130102');
  if (html) mail.html = decode(html, /charset=["']?([\w-]+)/i.exec(latin1(html.subarray(0, 1024)))?.[1]);
  const dirs = new Set([...streams.keys()].filter((k) => k.startsWith('__attach_version1.0_#')).map((k) => k.slice(0, k.indexOf('/') + 1)));
  for (const d of [...dirs].sort()) mail.files.push(prop('3707', d) || prop('3704', d));
  return mail;
}
