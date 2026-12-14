// The places a link can go through besides this server, as the share window, the settings and the connect window
// show them: by the brand of the service, with the account or address that tells two of a kind apart.
import type { TileMark } from '@glimstone/core';
import type { Remote, ShareTarget } from '@/api/admin';
import { ApiError } from '@/api/client';
import type { ShareTargetKind, ShareTargetRef } from '@/api/tools';
import castleparcel from '@/assets/brands/castleparcel.svg?url';
import gokapi from '@/assets/brands/gokapi.png?url';
import zipline from '@/assets/brands/zipline.png?url';
import { glyphComponent } from '@/core/glyphs';
import { markOf, productName } from '@/features/config/remotes';
import { locale, t } from '@/i18n';
import { scene } from '@/ui/house/scenes';

export type Caps = ShareTarget['caps'];
// This server, until the list of targets arrives, and wherever there is no other.
export const OWN: ShareTarget = { id: 'own', kind: 'own', name: '', address: '', account: '', default: true, caps: { expiry: true, limit: true, password: true } };
// A brand's own drawing as markup, or a picture file where the catalog has none, and the glyph without either.
export interface Brand { svg?: string; img?: string; glyph: string }

const PICTURES: Partial<Record<ShareTargetKind, string>> = { castleparcel, gokapi, zipline };
const NAMES: Partial<Record<ShareTargetKind, string>> = { castleparcel: 'CastleParcel', nextcloud: 'Nextcloud', zipline: 'Zipline', gokapi: 'Gokapi' };

// product is the catalog's id of the cloud behind an rclone remote.
export function brandOf(kind: ShareTargetKind, product = ''): Brand {
  const img = PICTURES[kind];
  if (img) return { img, glyph: 'IconLink' };
  if (kind === 'own') return { glyph: 'IconLink' };
  const m = markOf(kind === 'rclone' ? product : kind);
  return m.mark ? { svg: m.mark.svg, glyph: m.glyph } : { glyph: m.glyph };
}

const productOf = (r?: Remote) => r?.provider ?? r?.type ?? '';

export interface Shown { title: string; sub: string; brand: Brand }

// A remote rclone does not know a product for keeps its own name as the title.
export function shownTarget(target: ShareTarget, remotes: readonly Remote[]): Shown {
  if (target.kind === 'own') return { title: t('share.targets.own'), sub: location.host, brand: brandOf('own') };
  if (target.kind === 'rclone') {
    const product = productOf(remotes.find((r) => r.name === target.account));
    const named = !!product && productName(product) !== product;
    return { title: named ? productName(product) : target.name, sub: target.account, brand: brandOf('rclone', product) };
  }
  return { title: NAMES[target.kind] ?? target.name, sub: target.name, brand: brandOf(target.kind) };
}

// A link names its target only by id, kind and name, which for rclone is the remote.
export const shownRef = (ref: ShareTargetRef, remotes: readonly Remote[]) => shownTarget({ ...OWN, ...ref, account: ref.name, default: false }, remotes);

// The tile of a picker, which takes a picture file as an image inside an svg of its own.
export function tileMark(b: Brand): TileMark | ReturnType<typeof glyphComponent> {
  if (b.svg) return { svg: b.svg };
  if (b.img) return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><image href="${b.img}" width="24" height="24"/></svg>` };
  return glyphComponent(b.glyph);
}

// The goal of a house route: the brand as it is drawn, or for this server the picture of a finished link.
export function brandArt(b: Brand): string {
  if (b.svg) return `<span class="cs-brand">${b.svg}</span>`;
  if (b.img) return `<span class="cs-brand"><img src="${b.img}" alt=""></span>`;
  return scene('sharedone');
}

export function howItGoes(kind: ShareTargetKind, where: string) {
  return t(`share.targets.how.${kind === 'gokapi' || kind === 'zipline' ? 'upload' : kind}`, { name: where });
}

// The options a target does not know, named once under the ones it does.
export function lacks(caps: Caps, name: string) {
  const no = (['expiry', 'limit', 'password'] as const).filter((k) => !caps[k]).map((k) => t(`share.targets.no.${k}`));
  if (!no.length) return '';
  return t('share.targets.lacks', { name, list: new Intl.ListFormat(locale(), { type: 'conjunction' }).format(no) });
}

const DAY_S = 86400;
const OWN_STEPS = [DAY_S, 7 * DAY_S, 30 * DAY_S, 0];
const WORDED_DAYS = [1, 7, 30];

export function expiryLabel(secs: number) {
  if (!secs) return t('share.expiry.0');
  const days = secs / DAY_S;
  if (WORDED_DAYS.includes(days)) return t(`share.expiry.${days}`);
  const [n, unit] = secs % DAY_S ? [secs / 3600, 'hour'] : [days, 'day'];
  return new Intl.NumberFormat(locale(), { style: 'unit', unit, unitDisplay: 'long' }).format(n);
}

// The expiries a link can have, as ids in seconds for the form. Without steps of its target's own, the days this
// server offers.
export const expiryChoices = (steps = OWN_STEPS) => steps.map((s) => [String(s), expiryLabel(s)] as const);

export const WHY = [
  'unreachable', 'tokenRejected', 'notAllowed', 'noPublicLinks', 'notTheServer', 'badAddress', 'noRemote', 'unavailable', 'unknownKind',
  'targetRefused', 'tooLarge', 'storageFull', 'rateLimited', 'expiryTooLong', 'targetCannot', 'targetFixed', 'revokeFailed', 'passwordGone',
  'targetTaken', 'noTarget',
];

export function explain(code?: string, params: Record<string, unknown> = {}) {
  return code && WHY.includes(code) ? t(`share.why.${code}`, { reason: String(params.reason ?? '') }) : undefined;
}
export function whyNot(e: unknown) {
  const p = e instanceof ApiError ? e.problem : undefined;
  return explain(p?.code, p?.params) ?? (e instanceof Error ? e.message : String(e));
}

// What the connect window offers: the self-hosted sharers by kind, then the clouds rclone makes public links on, by
// the catalog's id, and any other remote last.
export interface Connectable { id: string; kind: Exclude<ShareTargetKind, 'own'>; group: 'self' | 'cloud' }
const CLOUDS = ['gdrive', 'dropbox', 'onedrive', 'pcloud', 'mega', 'box'];
export const CONNECTABLE: Connectable[] = [
  ...(['castleparcel', 'nextcloud', 'zipline', 'gokapi'] as const).map((kind) => ({ id: kind, kind, group: 'self' as const })),
  ...CLOUDS.map((id) => ({ id, kind: 'rclone' as const, group: 'cloud' as const })),
  { id: 'rclone', kind: 'rclone', group: 'cloud' },
];
export const kindName = (kind: ShareTargetKind) => NAMES[kind] ?? kind;
export const remotesFor = (id: string, remotes: readonly Remote[]) => (id === 'rclone' ? [...remotes] : remotes.filter((r) => productOf(r) === id));
