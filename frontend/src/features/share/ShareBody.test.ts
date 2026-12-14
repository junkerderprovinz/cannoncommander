import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import type { ShareTarget } from '@/api/admin';
import { loadMarks } from '@/features/config/remotes';
import { remotes } from '@/features/remotes/store';
import type { Entry } from '@/files/entries';
import { addMessages, setLanguage } from '@/i18n';
import de from './de.json';
import en from './en.json';
import { newForm } from './link';
import ShareBody, { type ShareState } from './ShareBody.vue';
import { OWN } from './targets';

beforeAll(async () => {
  addMessages('share', { de, en });
  await setLanguage('de');
  await loadMarks();
});

let app: ReturnType<typeof createApp> | undefined;
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = '';
});

const castle: ShareTarget = {
  id: 'c1', kind: 'castleparcel', name: 'parcel.example.org', address: 'https://parcel.example.org', account: '', default: true,
  caps: { expiry: true, limit: true, password: true, expirySteps: [3600, 21600, 86400, 604800, 2592000, 0] },
};
const drive: ShareTarget = { id: 'r1', kind: 'rclone', name: 'drive-privat', address: '', account: 'drive-privat', default: false, caps: { expiry: false, limit: false, password: false } };
const k = { name: 'Urlaub 2026', dir: true, size: 0 } as Entry;

async function open(targets: ShareTarget[], picked: string) {
  remotes.list = [{ name: 'drive-privat', type: 'drive', provider: 'gdrive', path: '', mount: '', label: '', mounted: true, mountOnStart: true }];
  const st: ShareState = reactive({ existing: [], targets, picked });
  const f = reactive(newForm(k.name, true));
  app = createApp({ render: () => h(ShareBody, { k, f, st, reroll: () => {} }) });
  app.mount(document.body.appendChild(document.createElement('div')));
  await nextTick();
  return { st, f };
}
const q = (sel: string) => document.querySelector<HTMLElement>(sel);
const labels = (sel: string) => [...document.querySelectorAll(sel)].map((x) => x.textContent?.trim());

describe('the share window', () => {
  it('keeps the options of a link on this server when there is no other place', async () => {
    await open([OWN], 'own');
    expect(q('.house-tiles')).toBeNull();
    expect(q('.house-head')?.textContent).toBe('Urlaub 2026 teilen');
    expect(q('#cs-slug')).not.toBeNull();
    expect(q('#cs-notify')).not.toBeNull();
  });

  it('leads with the places as tiles and shows only what the picked one knows, in its own steps', async () => {
    const { st, f } = await open([OWN, castle, drive], 'c1');
    expect(labels('.house-tg-name')).toEqual(['Eigener Link', 'CastleParcel', 'Google Drive']);
    expect(q('[data-target="c1"]')?.getAttribute('aria-checked')).toBe('true');
    expect(q('#cs-slug')).toBeNull();
    expect(labels('.house-end figcaption')).toEqual(['Urlaub 2026', 'CastleParcel']);
    expect(labels('[data-opt="exp"] .glim-selector-item, [data-opt="exp"] button')).toEqual(expect.arrayContaining(['1 Stunde', '6 Stunden', 'Unbegrenzt']));
    expect(f.exp).toBe('604800');

    q('[data-target="r1"]')!.click();
    await nextTick();
    expect(st.picked).toBe('r1');
    expect(q('[data-opt="exp"]')).toBeNull();
    expect(q('[data-opt="limit"]')).toBeNull();
    expect(q('[data-opt="pw"]')).toBeNull();
    expect(q('.cs-lacks')?.textContent).toBe('Links über Google Drive kennen kein Ablaufdatum, kein Download-Limit und kein Passwort.');
    expect(q('.cs-how')?.textContent).toContain('drive-privat');
  });

  it('moves an expiry the picked place does not know to one it does', async () => {
    const { st, f } = await open([OWN, castle], 'own');
    f.exp = '2592000';
    st.picked = 'c1';
    await nextTick();
    expect(f.exp).toBe('2592000');
    f.exp = '21600';
    st.picked = 'own';
    await nextTick();
    expect(f.exp).toBe('604800');
  });
});
