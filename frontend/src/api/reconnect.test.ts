import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connect, disconnect, on, reconnect } from './sse';

class Stream extends EventTarget {
  static OPEN = 1;
  static CLOSED = 2;
  static all: Stream[] = [];
  readyState = 0;
  constructor(readonly url: string) { super(); Stream.all.push(this); }
  open() { this.readyState = 1; this.dispatchEvent(new Event('open')); }
  fail(readyState: number) { this.readyState = readyState; this.dispatchEvent(new Event('error')); }
  close() { this.readyState = 2; }
}
const last = () => Stream.all.at(-1)!;

describe('reconnecting the event stream', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Stream.all = [];
    vi.stubGlobal('EventSource', Stream);
  });
  afterEach(() => {
    disconnect();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('opens a new stream when the browser has given up on the old one', () => {
    const done = vi.fn();
    on('job.done', done);
    connect();
    last().open();
    last().fail(Stream.CLOSED);
    vi.advanceTimersByTime(3000);
    expect(Stream.all).toHaveLength(2);
    last().dispatchEvent(new MessageEvent('job.done', { data: '{"type":"job.done"}' }));
    expect(done).toHaveBeenCalledOnce();
  });

  it('keeps trying, with longer pauses, until the server is back', () => {
    connect();
    last().fail(Stream.CLOSED);
    vi.advanceTimersByTime(3000);
    last().fail(Stream.CLOSED);
    vi.advanceTimersByTime(3000);
    expect(Stream.all).toHaveLength(2);
    vi.advanceTimersByTime(3000);
    expect(Stream.all).toHaveLength(3);
  });

  it('leaves the reconnect to the browser while it still tries', () => {
    connect();
    last().open();
    last().fail(0);
    vi.advanceTimersByTime(10_000);
    expect(Stream.all).toHaveLength(1);
  });

  it('replaces a stream that has gone silent', () => {
    connect();
    last().open();
    vi.advanceTimersByTime(50_000);
    last().dispatchEvent(new MessageEvent('heartbeat', { data: '{"type":"heartbeat"}' }));
    vi.advanceTimersByTime(50_000);
    expect(Stream.all).toHaveLength(1);
    vi.advanceTimersByTime(30_000);
    expect(Stream.all).toHaveLength(2);
    expect(Stream.all[0]!.readyState).toBe(Stream.CLOSED);
  });

  it('asks for a fresh state after every reconnect, not at the start', () => {
    const resync = vi.fn();
    on('resync', resync);
    connect();
    last().open();
    expect(resync).not.toHaveBeenCalled();
    last().fail(0);
    last().open();
    expect(resync).toHaveBeenCalledTimes(1);
    last().fail(Stream.CLOSED);
    vi.advanceTimersByTime(3000);
    last().open();
    expect(resync).toHaveBeenCalledTimes(2);
  });

  it('asks for a fresh state when the very first stream came late', () => {
    const resync = vi.fn();
    on('resync', resync);
    connect();
    last().fail(Stream.CLOSED);
    vi.advanceTimersByTime(3000);
    last().open();
    expect(resync).toHaveBeenCalledOnce();
  });

  it('replaces an open stream on demand and leaves one that is still being opened', () => {
    connect();
    reconnect();
    expect(Stream.all).toHaveLength(1);
    last().open();
    reconnect();
    expect(Stream.all).toHaveLength(2);
    expect(Stream.all[0]!.readyState).toBe(Stream.CLOSED);
  });

  it('stays closed after a sign out', () => {
    connect();
    last().open();
    last().fail(Stream.CLOSED);
    disconnect();
    vi.advanceTimersByTime(200_000);
    expect(Stream.all).toHaveLength(1);
  });
});
