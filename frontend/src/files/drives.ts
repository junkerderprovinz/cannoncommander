// Drives of the computer the desktop app runs on, named the way its own file manager names them: a network drive by
// its share and server, as daten (\\nas) in Explorer and daten auf nas in Nautilus, any other by the label it was
// given or else by what kind of drive it is, and on Windows with its letter, as in USB-Laufwerk (E:). A name the person
// gave the drive in the app goes before all of these.
import type { DriveKind, Volume } from '@/api/types';
import { fmtSize } from '@/core/format';
import { prefs } from '@/core/prefs';
import { t } from '@/i18n';

export interface DriveLike { path?: string; label?: string; kind?: DriveKind; remote?: string; size?: number }

const GLYPHS: Record<DriveKind, string> = { fixed: 'IconDatabase', removable: 'IconFlash', optical: 'IconDisc', network: 'IconNetwork', virtual: 'IconDisc' };
export const driveGlyph = (kind: DriveKind) => GLYPHS[kind];

export function driveName(d: DriveLike): string {
  const letter = /^\/([A-Za-z])$/.exec(d.path ?? '')?.[1];
  const share = /^\\\\([^\\]+)\\(.+)$/.exec(d.remote ?? '');
  const url = /^\w+:\/\/(?:[^@/]*@)?([^/]+)\/(.+)$/.exec(d.remote ?? '');
  const kind = d.kind === 'virtual' ? 'fixed' : d.kind ?? 'fixed';
  const word = (d.path && prefs.driveNames[d.path])
    || (share ? `${share[2]} (\\\\${share[1]})` : '')
    || (url ? t('drives.shareOn', { share: url[2], server: url[1] }) : '')
    || d.label
    || (d.kind === 'network' ? d.remote : '')
    || (!letter && d.size ? t('drives.volume', { size: fmtSize(d.size) }) : '')
    || t(`drives.${kind}`);
  return letter ? `${word} (${letter.toUpperCase()}:)` : word;
}

// What the footer says about the space left where a folder lies, naming a drive of the computer as the
// drives card does.
export const freeText = (v: Volume) =>
  v.kind && v.label ? t('files.freeOn', { name: v.label, size: fmtSize(v.free) }) : t('files.free', { size: fmtSize(v.free) });
