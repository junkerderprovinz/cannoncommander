import { componentText, dismissedNoticeCount, restoreNotices, setNoticeDismissed } from '@glimstone/core';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import { prefs } from '@/core/prefs';
import { addMessages, languages, locale, setLanguage, setRegion } from '@/i18n';
import en from '../en.json';
import Look from './Look.vue';

let app: ReturnType<typeof createApp> | undefined;
beforeEach(async () => {
  setActivePinia(createPinia());
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  addMessages('config', { en });
  await setLanguage('en');
  prefs.language = 'en';
  prefs.region = '';
  app = createApp(Look);
  app.mount(document.body.appendChild(document.createElement('div')));
  for (let i = 0; i < 3; i++) await nextTick();
});
afterEach(async () => {
  app?.unmount();
  document.body.innerHTML = '';
  prefs.language = '';
  prefs.region = '';
  setRegion('');
  await setLanguage('de');
});

const field = (name: string) => document.querySelector<HTMLElement>(`[data-glim="${name}"]`)!;
const trigger = (name: string) => field(name).querySelector<HTMLElement>('.glim-select-trigger')!;
const shown = (name: string) => trigger(name).querySelector('.glim-select-value > :not(.glim-select-ghost)')?.textContent;
const LISTS: Record<string, string> = { LanguagePicker: 'a-langs', RegionPicker: 'a-regions' };
const option = (name: string, label: string) =>
  [...document.querySelectorAll<HTMLElement>(`#${LISTS[name]} [role="option"]`)].find((o) => o.querySelector('[data-part="item-text"]')?.textContent?.trim() === label);
async function pick(name: string, label: string) {
  trigger(name).click();
  await nextTick();
  option(name, label)!.click();
  await nextTick();
}

describe('the language row', () => {
  it('shows the stored language by its own name and flag', () => {
    expect(shown('LanguagePicker')).toBe('English');
    expect(trigger('LanguagePicker').querySelector('[data-flag="gb"]')).not.toBeNull();
  });

  it('lists each language the app speaks beside its flag', async () => {
    trigger('LanguagePicker').click();
    await nextTick();
    for (const l of languages()) expect(option('LanguagePicker', l.name)!.querySelector(`[data-flag="${l.flag}"]`), l.name).not.toBeNull();
  });

  it('saves the language picked', async () => {
    await pick('LanguagePicker', 'Deutsch');
    expect(prefs.language).toBe('de');
  });
});

describe('the region row', () => {
  it('starts on automatic and names the country it found', () => {
    expect(shown('RegionPicker')).toMatch(/^Automatic \(.+\)$/);
  });

  it('formats for a picked country and saves it', async () => {
    await pick('RegionPicker', 'United States');
    expect(prefs.region).toBe('US');
    expect(locale()).toBe('en-US');
  });

  it('keeps a country stored before', async () => {
    app!.unmount();
    prefs.region = 'AT';
    app = createApp(Look);
    app.mount(document.body.appendChild(document.createElement('div')));
    await nextTick();
    expect(shown('RegionPicker')).toBe('Austria');
  });
});

it('gives the language and the region the same width', () => {
  expect(field('LanguagePicker').className).toContain('glim-select--hug');
  expect(field('RegionPicker').className).toContain('glim-select--hug');
});

describe('the notices row', () => {
  const button = () => document.querySelector<HTMLButtonElement>('#a-notices')!;

  it('rests while no notice is hidden', () => {
    expect(button().textContent?.trim()).toBe(componentText('en').notice.restore);
    expect(button().disabled).toBe(true);
  });

  it('brings back every hidden notice', async () => {
    setNoticeDismissed('mcp-desktop-port', true);
    await nextTick();
    expect(button().disabled).toBe(false);
    button().click();
    await nextTick();
    expect(dismissedNoticeCount()).toBe(0);
    expect(button().disabled).toBe(true);
  });

  afterEach(restoreNotices);
});

it('sets the ground tone\'s strength in the first card, right under OLED', () => {
  const cards = [...document.querySelectorAll('[data-glim="Card"]')];
  const strength = document.querySelector('#a-tone-strength')!;
  const row = strength.closest('[data-glim="FieldRow"]')!;
  expect(strength.closest('[data-glim="Card"]')).toBe(cards[0]);
  expect(row.querySelector('#a-tone')).toBeNull();
  expect(row.previousElementSibling?.querySelector('#a-oled')).not.toBeNull();
});

it('keeps the ground tone\'s colours in the colours card, under the accent', () => {
  const tone = document.querySelector('#a-tone')!;
  const row = tone.closest('[data-glim="FieldRow"]')!;
  expect(tone.closest('[data-glim="Card"]')?.textContent).toContain('Accent colour');
  expect(row.previousElementSibling?.querySelector('#a-accent')).not.toBeNull();
});
