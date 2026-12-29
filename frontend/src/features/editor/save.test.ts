import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { host } from '@/core/host';
import { winStack } from '@/core/windows';
import { addMessages } from '@/i18n';
import de from '@/features/elevate/de.json';
import en from '@/features/elevate/en.json';
import { makeDoc, writeDoc } from './docs';

addMessages('elevate', { de, en });

const HOSTS = '/C/Windows/System32/drivers/etc';
let sent: Record<string, unknown>[] = [];
const doc = () => makeDoc('hosts', HOSTS, { text: 'old', encoding: 'utf-8', eol: 'crlf', etag: '"1"', readOnly: false, cut: false });

beforeEach(() => {
  Object.assign(host, { desktop: true, os: 'windows' });
  winStack.splice(0);
  sent = [];
  vi.stubGlobal('fetch', vi.fn(async (_: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    sent.push({ ...body, match: new Headers(init.headers).get('If-Match') });
    if (!body.elevate) return Response.json({ type: 'about:blank', title: 'Forbidden', status: 403, code: 'denied' }, { status: 403 });
    return Response.json({ size: 3, mtime: '' }, { headers: { ETag: '"2"' } });
  }));
});
afterEach(() => {
  Object.assign(host, { desktop: false, os: '' });
  vi.unstubAllGlobals();
});

it('saves with administrator rights once the person agrees', async () => {
  const d = doc();
  const done = writeDoc(d, 'new');
  await vi.waitFor(() => expect(winStack).toHaveLength(1));
  expect(winStack[0]!.props!.sub).toMatch(/^Um hosts zu speichern, brauchst du Administratorrechte\./);
  winStack[0]!.foot.find((f) => f.primary)!.run!(document.body);
  winStack[0]!.close();
  expect(await done).toBe(true);
  expect(sent.map((s) => [s.text, s.elevate, s.match])).toEqual([['new', undefined, '"1"'], ['new', true, '"1"']]);
  expect(d).toMatchObject({ saved: 'new', etag: '"2"', dirty: false });
});

it('keeps the text unsaved when the person does not give the rights', async () => {
  const d = doc();
  const done = writeDoc(d, 'new');
  await vi.waitFor(() => expect(winStack).toHaveLength(1));
  winStack[0]!.close();
  expect(await done).toBe(false);
  expect(sent).toHaveLength(1);
  expect(d).toMatchObject({ saved: 'old', etag: '"1"' });
});
