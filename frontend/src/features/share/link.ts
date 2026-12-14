// The options every new link has, for a single file as for a collection, and what the server makes of them.
import type { ShareTarget } from '@/api/admin';
import { ApiError } from '@/api/client';
import { type Share, type ShareCreate, tools } from '@/api/tools';
import { now } from '@/core/format';
import { toast } from '@/core/toast';
import type { FootButton } from '@/core/windows';
import { plural, t } from '@/i18n';
import { whyNot } from './targets';

// exp is the time the link stays valid, in seconds, 0 for no end.
export interface LinkForm { slug: string; message: string; exp: string; limit: string; pw: boolean; pass: string; uploads: boolean; notify: boolean; folder: boolean }
export const MESSAGE_MAX = 2000;
export const SLUG = /^[a-z0-9][a-z0-9-]{2,39}$/;

// A few letters that are hard to guess, then the name, so the address still says what it leads to.
export function slugFor(name: string) {
  const id = Array.from({ length: 4 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 31)]).join('');
  const words = name.toLowerCase().replace(/\.[^.]+$/, '').normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 18);
  return `${id}-${words || 'link'}`;
}
export const limitChoices = () => ['0', '1', '5', '10', '25'].map((n) => [n, n === '0' ? t('share.none') : n] as const);
export const newForm = (name: string, folder: boolean): LinkForm => ({ slug: slugFor(name), message: '', exp: String(7 * 86400), limit: '0', pw: false, pass: '', uploads: false, notify: false, folder });

// Checks the form as the server would and says what is wrong, or hands back the request. A link on another server
// takes only the options its target knows, and none of the ones only this server's own links have.
export function readForm(f: LinkForm, target?: Pick<ShareTarget, 'id' | 'caps'>): Omit<ShareCreate, 'paths'> | null {
  const slug = f.slug.trim().toLowerCase(), secs = Number(f.exp), message = f.message.trim();
  const expires = secs ? new Date(now() + secs * 1000).toISOString() : null;
  if (target && target.id !== 'own') {
    const { caps } = target;
    return {
      target: target.id, ...(caps.expiry ? { expires } : {}), ...(caps.limit ? { limit: Number(f.limit) } : {}),
      ...(caps.password && f.pw ? { password: f.pass } : {}),
    };
  }
  if (!SLUG.test(slug)) { toast(t('share.badSlug'), 'warn'); return null; }
  if (message.length > MESSAGE_MAX) { toast(plural(MESSAGE_MAX, 'share.longMessage'), 'warn'); return null; }
  return {
    slug, expires, limit: Number(f.limit), notify: f.notify,
    ...(message ? { message } : {}), ...(f.pw ? { password: f.pass } : {}), ...(f.folder && f.uploads ? { uploads: true } : {}),
  };
}

// Removing a link cannot be taken back, so the button asks on its first click.
export const removeLink = (id: string): FootButton => ({
  label: t('share.remove'), g: 'IconUnlink', sure: t('core.sureRemove'),
  run: () => { tools.dropShare(id).then(() => toast(t('share.removed')), (e) => toast(whyNot(e), 'warn')); },
});

export async function create(req: ShareCreate): Promise<Share | null> {
  try {
    const made = await tools.share(req);
    if (made.short) toast(t('signin.longer'));
    return made;
  } catch (e) {
    toast(e instanceof ApiError && e.status === 409 ? t('share.slugTaken') : whyNot(e), 'warn');
    return null;
  }
}
