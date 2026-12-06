import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp, nextTick } from 'vue';
import { host } from '@/core/host';
import { prefs } from '@/core/prefs';
import { loadFeatures } from '@/features';
import { registerFileActions } from '@/files/actions';
import { setLanguage } from '@/i18n';
import { usePanels } from '@/stores/panels';
import { whenOf } from './custom';
import MenuTab from './MenuTab.vue';

let app: ReturnType<typeof createApp> | undefined;
beforeAll(() => {
  setLanguage('de');
  setActivePinia(createPinia());
  usePanels();
  registerFileActions();
  loadFeatures();
});
beforeEach(async () => {
  host.desktop = false;
  delete prefs.menuHidden;
  delete prefs.menuWhen;
  delete prefs.menuOrder;
  app = createApp(MenuTab);
  app.mount(document.body.appendChild(document.createElement('div')));
  await nextTick();
});
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = '';
});

const choices = (row: string) => [...document.querySelectorAll<HTMLElement>(`[data-menu-row="${row}"] [role="radio"]`)];
const chosen = (row: string) => choices(row).find((c) => c.getAttribute('aria-checked') === 'true')?.textContent?.trim();

describe('the tile Kontextmenü', () => {
  it('shows for each row whether it comes always, only with Shift or never', () => {
    expect(choices('row:copyPath').map((c) => c.textContent?.trim())).toEqual(['Immer', 'Nur mit Umschalt', 'Nie']);
    expect(chosen('row:copyPath')).toBe('Nur mit Umschalt');
    expect(chosen('row:clipCut')).toBe('Immer');
  });

  it('lists the properties last, as both menus show them', () => {
    for (const kind of ['row', 'list']) {
      const listed = [...document.querySelectorAll<HTMLElement>(`[data-menu-row^="${kind}:"]`)].map((r) => r.dataset.menuRow);
      expect(listed.at(-1)).toBe(`${kind}:props`);
    }
  });

  it('keeps the choice made', async () => {
    choices('row:copyPath')[0]!.click();
    await nextTick();
    expect(whenOf('row', 'copyPath')).toBe('always');
    choices('row:clipCut')[2]!.click();
    await nextTick();
    expect(whenOf('row', 'clipCut')).toBe('never');
    expect(document.querySelector('[data-menu-row="row:clipCut"]')!.classList).toContain('sm-off');
  });
});
