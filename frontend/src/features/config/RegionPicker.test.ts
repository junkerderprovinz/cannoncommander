import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp, nextTick } from 'vue';
import { prefs } from '@/core/prefs';
import { addMessages, locale, setLanguage, setRegion } from '@/i18n';
import { COUNTRIES } from '@/i18n/countries';
import { SRC } from '@/testing/motionCss';
import en from './en.json';
import RegionPicker from './RegionPicker.vue';

let app: ReturnType<typeof createApp> | undefined;
beforeEach(async () => {
  addMessages('config', { en });
  await setLanguage('en');
  prefs.region = '';
  app = createApp(RegionPicker);
  app.mount(document.body.appendChild(document.createElement('div')));
  for (let i = 0; i < 3; i++) await nextTick();
});
afterEach(async () => {
  app?.unmount();
  document.body.innerHTML = '';
  prefs.region = '';
  setRegion('');
  await setLanguage('de');
});

const trigger = () => document.querySelector<HTMLElement>('.glim-select-trigger')!;
const option = (name: string) => [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => o.textContent?.trim() === name);

describe('the region picker', () => {
  it('starts on automatic and names the region it found', () => {
    expect(trigger().querySelector('.glim-select-value > :not(.glim-select-ghost)')?.textContent).toMatch(/^Automatic \(.+\)$/);
  });

  it('shows the flag of the region it found beside automatic', async () => {
    expect(trigger().querySelector('.glim-select-glyph .fi')?.className).toMatch(/\bfi-[a-z]{2}\b/);
    trigger().click();
    await nextTick();
    const auto = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => o.textContent?.trim().startsWith('Automatic'));
    expect(auto?.querySelector('.fi')?.className).toMatch(/\bfi-[a-z]{2}\b/);
  });

  it('offers all 249 countries ISO 3166 lists, and Kosovo', () => {
    expect(new Set(COUNTRIES).size).toBe(250);
    for (const code of ['AQ', 'BV', 'GS', 'HM', 'SJ', 'TF', 'XK']) expect(COUNTRIES, code).toContain(code);
  });

  it('has a flag to draw for every country', () => {
    const css = readFileSync(join(SRC, 'i18n', 'flags.css'), 'utf8');
    for (const code of COUNTRIES) expect(css, code).toContain(`.fi-${code.toLowerCase()} {`);
  });

  it('leaves the drawings out of the flag stylesheet, so all of them cost nothing until one is shown', () => {
    expect(readFileSync(join(SRC, 'i18n', 'flags.css'), 'utf8').length).toBeLessThan(50_000);
  });

  it('formats for a picked country and saves it', async () => {
    trigger().click();
    await nextTick();
    option('United States')!.click();
    await nextTick();
    expect(prefs.region).toBe('US');
    expect(locale()).toBe('en-US');
  });
});
