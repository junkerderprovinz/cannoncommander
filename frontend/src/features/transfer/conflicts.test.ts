import { createPinia, setActivePinia } from 'pinia';
import { createApp, nextTick, reactive } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Job, JobConflict } from '@/api/ops';
import { winStack } from '@/core/windows';
import { addMessages } from '@/i18n';
import { useJobs } from '@/stores/jobs';
import ConflictsBody from './ConflictsBody.vue';
import { askRunning, resolveConflicts } from './conflicts';
import de from './de.json';
import en from './en.json';

addMessages('transfer', { de, en });

const side = (mtime: string) => ({ path: '', dir: false, size: 41_000_000, mtime });
const conflict = (key: string, newer?: 'source' | 'target'): JobConflict => ({ key, source: side('2026-04-16T13:18:00Z'), target: side('2026-04-16T13:18:00Z'), ...(newer ? { newer } : {}) });
const top = () => winStack.at(-1)!;
const buttons = () => top().foot.filter((f) => f.label).map((f) => f.label);
function press(label: string) {
  const w = top(), f = w.foot.find((b) => b.label === label)!;
  if (!f.run || f.run(w.el!) !== false) w.close();
}

beforeEach(() => {
  setActivePinia(createPinia());
  winStack.splice(0);
});

describe('the conflict window', () => {
  it('asks in a house window that weighs the two versions', () => {
    void resolveConflicts([conflict('album.flac')], '/mnt/user/musik');
    expect(top()).toMatchObject({ house: 'choice', title: 'Konflikte' });
    expect(top().foot.some((f) => f.start !== undefined)).toBe(false);
  });

  it('answers a single name with one of the buttons in its foot', async () => {
    const answer = resolveConflicts([conflict('album.flac')], '/mnt/user/musik');
    expect(buttons()).toEqual(['Abbrechen', 'Ersetzen', 'Überspringen', 'Beide behalten']);
    expect(top().foot.filter((f) => f.label && f.label !== 'Abbrechen').map((f) => f.g)).toEqual(['IconSync', 'IconForward', 'IconCopy']);
    expect(top().foot.find((f) => f.primary)?.label).toBe('Beide behalten');
    press('Ersetzen');
    expect(await answer).toEqual({ 'album.flac': 'replace' });
    expect(winStack).toHaveLength(0);
  });

  it('offers Ersetzen first when the files are moved', async () => {
    const answer = resolveConflicts([conflict('album.flac')], '/mnt/user/musik', 'move');
    expect(top().foot.find((f) => f.primary)?.label).toBe('Ersetzen');
    press('Ersetzen');
    expect(await answer).toEqual({ 'album.flac': 'replace' });
  });

  it('goes on to the next name after each answer', async () => {
    const answer = resolveConflicts([conflict('a.mkv'), conflict('b.mkv'), conflict('c.mkv')], '/mnt/user/filme');
    press('Überspringen');
    expect(winStack).toHaveLength(1);
    expect((top().props!.st as { at: number }).at).toBe(1);
    press('Ersetzen');
    press('Beide behalten');
    expect(await answer).toEqual({ 'a.mkv': 'skip', 'b.mkv': 'replace', 'c.mkv': 'both' });
  });

  it('answers every name left at once when Für alle übernehmen is ticked', async () => {
    const answer = resolveConflicts([conflict('a.mkv'), conflict('b.mkv', 'source'), conflict('c.mkv', 'target')], '/mnt/user/filme');
    press('Überspringen');
    expect(buttons()).not.toContain('Nur Neuere ersetzen');
    (top().props!.st as { all: boolean }).all = true;
    await nextTick();
    expect(buttons()).toContain('Nur Neuere ersetzen');
    press('Nur Neuere ersetzen');
    expect(await answer).toEqual({ 'a.mkv': 'skip', 'b.mkv': 'replace', 'c.mkv': 'skip' });
    expect(winStack).toHaveLength(0);
  });

  it('answers nothing when it is left', async () => {
    const answer = resolveConflicts([conflict('a.mkv')], '/mnt/user/filme');
    press('Abbrechen');
    expect(await answer).toBeNull();
  });

  it('offers Ersetzen first to a move that meets a name on its way', () => {
    askRunning({ id: 'j2', kind: 'move', dest: '/mnt/user/filme' } as Job, conflict('b.mkv'));
    expect(top().foot.find((f) => f.primary)?.label).toBe('Ersetzen');
  });

  it('tells a waiting job the answer for its name and, when ticked, for all after it', async () => {
    const decide = vi.spyOn(useJobs(), 'decide').mockResolvedValue();
    const job = { id: 'j1', dest: '/mnt/user/filme' } as Job;
    askRunning(job, conflict('b.mkv', 'target'));
    expect(buttons()).not.toContain('Nur Neuere ersetzen');
    (top().props!.st as { all: boolean }).all = true;
    await nextTick();
    expect(buttons()).toContain('Nur Neuere ersetzen');
    press('Ersetzen');
    expect(decide).toHaveBeenCalledWith(job, 'b.mkv', 'replace', true);
  });
});

describe('the body of the conflict window', () => {
  let app: ReturnType<typeof createApp> | undefined;
  afterEach(() => {
    app?.unmount();
    document.body.innerHTML = '';
  });
  const mount = (conflicts: JobConflict[], at: number, later = false) => {
    app = createApp(ConflictsBody, { conflicts, dest: '/mnt/user/filme', st: reactive({ at, all: false }), later });
    app.mount(document.body.appendChild(document.createElement('div')));
  };
  const text = (sel: string) => document.querySelector(sel)?.textContent?.trim();
  const folder = (key: string): JobConflict => ({ key, source: { path: '', dir: true, size: 0, entries: 12, mtime: '2026-04-16T13:18:00Z' }, target: { path: '', dir: true, size: 0, entries: 9, mtime: '2026-04-16T13:18:00Z' } });

  it('asks about one name and says where it goes and how far along it is', () => {
    mount([conflict('a.mkv'), conflict('b.mkv'), conflict('c.mkv')], 1);
    expect(text('.house-head')).toBe('b.mkv gibt es im Ziel schon');
    expect(text('.house-sub')).toBe('2 von 3 Namen. Ziel ist /mnt/user/filme. Was soll mit der Datei passieren?');
    expect(text('.house-hint')).toBe('Ersetzen überschreibt die vorhandene Datei. Beide behalten legt die neue mit einer Nummer im Namen daneben ab.');
  });

  it('leaves the count out for a single name', () => {
    mount([conflict('a.mkv')], 0);
    expect(text('.house-sub')).toBe('Ziel ist /mnt/user/filme. Was soll mit der Datei passieren?');
  });

  it('says what Ersetzen does to a folder', () => {
    mount([folder('album')], 0);
    expect(text('.house-sub')).toBe('Ziel ist /mnt/user/filme. Was soll mit dem Ordner passieren?');
    expect(text('.house-hint')).toBe('Ersetzen führt beide Ordner zusammen. Beide behalten legt den neuen mit einer Nummer im Namen daneben ab.');
  });

  it('puts the new and the existing version side by side and calls out the larger and the newer one', () => {
    const c = conflict('a.mkv');
    c.source = { ...c.source, size: 52_000_000, mtime: '2026-12-12T10:00:00Z' };
    mount([c], 0);
    const sides = [...document.querySelectorAll('.house-versus .house-side')];
    expect(sides.map((s) => s.querySelector('b')?.textContent)).toEqual(['Neu', 'Vorhanden']);
    expect([...sides[0]!.querySelectorAll('em')].map((e) => e.textContent?.trim())).toEqual(['größer', 'neuer']);
    expect([...sides[0]!.querySelectorAll('.glim-num')].map((n) => n.textContent)).toEqual([expect.stringMatching(/\S größer$/), expect.stringMatching(/\S neuer$/)]);
    expect(sides[1]!.querySelectorAll('em')).toHaveLength(0);
  });

  it('offers to answer the rest the same way only while more than one name is left', () => {
    mount([conflict('a.mkv'), conflict('b.mkv'), conflict('c.mkv')], 0);
    expect(text('[data-glim="Toggle"]')).toBe('Für die übrigen 2 Namen genauso');
    app!.unmount();
    mount([conflict('a.mkv'), conflict('b.mkv'), conflict('c.mkv')], 1);
    expect(text('[data-glim="Toggle"]')).toBe('Für den nächsten Namen genauso');
    app!.unmount();
    mount([conflict('a.mkv'), conflict('b.mkv')], 1);
    expect(document.querySelector('[role="switch"]')).toBeNull();
  });

  it('offers Für alle übernehmen for the one name a running job asks about', () => {
    mount([conflict('a.mkv')], 0, true);
    expect(text('[data-glim="Toggle"]')).toBe('Für alle übernehmen');
  });
});
