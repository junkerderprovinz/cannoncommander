// The server's event stream. EventSource sends Last-Event-ID itself after a reconnect, so missed events arrive late, not
// never. Where it stays closed, a new stream takes its place and everything on screen loads again.
// Each tab has its own client id; the folders it shows are registered under it, and fs.changed comes only for those.
// In the desktop app the app itself speaks on the same stream, with types that start with desktop.
import { api, BASE } from './client';

export type EventType =
  | 'job.created' | 'job.progress' | 'job.state' | 'job.conflict' | 'job.done' | 'fs.changed' | 'trash.changed' | 'labels.changed'
  | 'undo.changed' | 'share.opened' | 'unraid.parity' | 'unraid.spin' | 'index.progress' | 'search.hits' | 'prefs.changed' | 'notify'
  | 'mcp.changed' | 'heartbeat' | 'resync' | `desktop.${string}`;

// One frame as the hub writes it: the topic names what it is about, such as fs:/mnt/user/filme.
export interface ServerEvent<T = unknown> { id?: number; type: EventType; topic?: string; time?: string; data?: T }

type Handler = (event: ServerEvent) => void;
const handlers = new Map<EventType, Set<Handler>>();
let source: EventSource | null = null;

function newClientId() {
  const id = crypto.randomUUID?.() ?? Math.random().toString(36).slice(2);
  try { sessionStorage.setItem('cannoncommander-client', id); } catch { /* the id lives as long as the page then */ }
  return id;
}
// A reload keeps the tab's id, so the server still has the folders it watched.
export const clientId = (() => {
  try { return sessionStorage.getItem('cannoncommander-client') || newClientId(); } catch { return newClientId(); }
})();

export function on(type: EventType, fn: Handler) {
  if (!handlers.has(type)) handlers.set(type, new Set());
  handlers.get(type)!.add(fn);
  source?.addEventListener(type, listener(type));
  return () => handlers.get(type)?.delete(fn);
}

const listeners = new Map<EventType, (e: MessageEvent) => void>();
function listener(type: EventType) {
  if (!listeners.has(type)) {
    listeners.set(type, (e: MessageEvent) => {
      const event: ServerEvent = e.data ? JSON.parse(e.data) : { type };
      handlers.get(type)?.forEach((fn) => fn(event));
    });
  }
  return listeners.get(type)!;
}

export function emit(event: ServerEvent) {
  handlers.get(event.type)?.forEach((fn) => fn(event));
}

let watched: string[] = [];
let sending: ReturnType<typeof setTimeout> | undefined;
// The folders on screen change in bursts while someone browses, so only the last set of a burst goes out.
export function watch(paths: string[]) {
  const next = [...new Set(paths)].filter((p) => !p.includes('::')).sort().slice(0, 64);
  if (next.join('\n') === watched.join('\n')) return;
  watched = next;
  clearTimeout(sending);
  sending = setTimeout(() => { if (source) api.watch(clientId, watched).catch(() => {}); }, 200);
}

// The server speaks up every 25 seconds, so a longer silence means a connection that died without a word.
const SILENCE = 70_000;
const FIRST_RETRY = 3000, LAST_RETRY = 30_000;
let retry = FIRST_RETRY;
let missed = false;
let silence: ReturnType<typeof setTimeout> | undefined;
let renewal: ReturnType<typeof setTimeout> | undefined;

function heard() {
  clearTimeout(silence);
  silence = setTimeout(renew, SILENCE);
}

function renew() {
  missed = true;
  source?.close();
  source = null;
  connect();
}

// For a caller that knows the stream has let something slip. One that is still being opened gets its time.
export function reconnect() {
  if (source && source.readyState === EventSource.OPEN) renew();
}

export function connect() {
  if (source) return;
  const stream = source = new EventSource(BASE + '/events?' + new URLSearchParams({ clientId }));
  heard();
  for (const type of handlers.keys()) stream.addEventListener(type, listener(type));
  stream.addEventListener('heartbeat', heard);
  stream.addEventListener('open', () => {
    heard();
    retry = FIRST_RETRY;
    // The server forgets a client's folders two minutes after its stream ends, so every new stream names them again.
    if (watched.length) api.watch(clientId, watched).catch(() => {});
    // A restarted server knows nothing of the events before it, so what is on screen loads again.
    if (missed) emit({ type: 'resync' });
    missed = false;
  });
  // A browser gives up for good when the server is unreachable or answers with an error, as it does while it updates.
  stream.addEventListener('error', () => {
    missed = true;
    if (stream.readyState !== EventSource.CLOSED) return;
    clearTimeout(silence);
    clearTimeout(renewal);
    renewal = setTimeout(renew, retry);
    retry = Math.min(retry * 2, LAST_RETRY);
  });
}

export function disconnect() {
  clearTimeout(silence);
  clearTimeout(renewal);
  source?.close();
  source = null;
  missed = false;
  retry = FIRST_RETRY;
}
