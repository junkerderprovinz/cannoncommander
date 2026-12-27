import { beforeAll, describe, expect, it } from 'vitest';
import type { Remote, ShareTarget } from '@/api/admin';
import type { Job } from '@/api/ops';
import { ApiError } from '@/api/client';
import { loadMarks } from '@/features/config/remotes';
import { jobError } from '@/features/jobs/label';
import { addMessages, setLanguage } from '@/i18n';
import de from './de.json';
import en from './en.json';
import { brandOf, CONNECTABLE, expiryChoices, howItGoes, lacks, shownTarget, WHY, whyNot } from './targets';

beforeAll(async () => {
  addMessages('share', { de, en });
  await setLanguage('de');
  await loadMarks();
});

const ALL = { expiry: true, limit: true, password: true };
const target = (over: Partial<ShareTarget>): ShareTarget => ({ id: 'x', kind: 'own', name: '', address: '', account: '', default: false, caps: ALL, ...over });
const remote = (name: string, type: string, provider?: string): Remote => ({ name, type, provider, path: '', mount: '', label: '', mounted: true, mountOnStart: true });

describe('share targets', () => {
  it('offers the expiry steps a target knows and nothing in between', () => {
    expect(expiryChoices([3600, 21600, 86400, 604800, 2592000, 0])).toEqual([
      ['3600', '1 Stunde'], ['21600', '6 Stunden'], ['86400', '1 Tag'], ['604800', '7 Tage'], ['2592000', '30 Tage'], ['0', 'Unbegrenzt'],
    ]);
    expect(expiryChoices().map(([id]) => id)).toEqual(['86400', '604800', '2592000', '0']);
  });

  it('names in one sentence what links of a target cannot do', () => {
    expect(lacks({ expiry: false, limit: false, password: false }, 'Google Drive')).toBe('Links über Google Drive kennen kein Ablaufdatum, kein Download-Limit und kein Passwort.');
    expect(lacks({ expiry: true, limit: false, password: true }, 'Nextcloud')).toBe('Links über Nextcloud kennen kein Download-Limit.');
    expect(lacks(ALL, 'CastleParcel')).toBe('');
  });

  it('shows an rclone target as the cloud behind its remote, with that cloud\'s mark', () => {
    const shown = shownTarget(target({ kind: 'rclone', name: 'drive-privat', account: 'drive-privat' }), [remote('drive-privat', 'drive', 'gdrive')]);
    expect(shown).toMatchObject({ title: 'Google Drive', sub: 'drive-privat' });
    expect(shown.brand.mark?.svg).toMatch(/^<svg /);
    expect(shownTarget(target({ kind: 'rclone', name: 'weg', account: 'weg' }), []).title).toBe('weg');
  });

  it('gives every sharer its own mark with the colour its tile lights up in, and this server the link glyph', () => {
    for (const kind of ['castleparcel', 'gokapi', 'zipline', 'nextcloud'] as const) {
      const { mark } = brandOf(kind);
      expect(mark?.svg, kind).toMatch(/^<svg /);
      expect(mark?.tile, kind).toMatch(/^#[0-9a-f]{6}$/i);
      expect(mark?.ink, kind).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(brandOf('own')).toEqual({ glyph: 'IconLink' });
    expect(shownTarget(target({ kind: 'castleparcel', name: 'parcel.example.org' }), [])).toMatchObject({ title: 'CastleParcel', sub: 'parcel.example.org' });
  });

  it('says how sharing through each kind goes, with the place it goes to', () => {
    expect(howItGoes('castleparcel', 'parcel.example.org')).toContain('parcel.example.org');
    expect(howItGoes('rclone', 'drive-privat')).toContain('CannonCommander/Shared');
    expect(howItGoes('gokapi', 'g.example')).toBe(howItGoes('zipline', 'g.example'));
  });

  it('names the cloud folder by the name the server writes to, in every language', () => {
    const tables = { de, en, ...import.meta.glob('/src/i18n/locales/*.json', { eager: true, import: 'default' }) };
    for (const [lang, table] of Object.entries(tables)) {
      const folders = JSON.stringify(table).match(/CannonCommander\/[\w-]+/g) ?? [];
      expect(new Set(folders), lang).toEqual(new Set(['CannonCommander/Shared']));
    }
  });

  it('explains every code a target can answer with, and passes the reason of a refusal on', () => {
    for (const code of WHY) expect(whyNot(new ApiError(400, { type: '', title: '', status: 400, code })), code).not.toMatch(/share\.why|^HTTP/);
    const refused = new ApiError(400, { type: '', title: '', status: 400, code: 'targetRefused', params: { reason: 'quota' } });
    expect(whyNot(refused)).toContain('quota');
    expect(whyNot(new Error('kaputt'))).toBe('kaputt');
  });

  it('lists the self-hosted sharers and the clouds rclone links to as tiles to connect', () => {
    expect(CONNECTABLE.map((c) => c.id)).toEqual(['castleparcel', 'nextcloud', 'zipline', 'gokapi', 'gdrive', 'dropbox', 'onedrive', 'pcloud', 'mega', 'box', 'rclone']);
    expect(CONNECTABLE.filter((c) => c.kind === 'rclone')).toHaveLength(7);
  });
});

describe('a share job that failed', () => {
  it('says why in the jobs list in the words the share window uses', () => {
    const job = { error: 'storage full on target', errorCode: 'storageFull' } as Job;
    expect(jobError(job)).toBe('Auf dem Server ist kein Platz mehr frei.');
  });
});
