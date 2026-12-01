import { applyLayout } from '@glimstone/core';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import { host } from '@/core/host';
import { settingsShown, settingsTab, settingsTabs, view } from '@/core/views';
import { sheets } from '@/testing/motionCss';
import SettingsPage from './SettingsPage.vue';

const body = (id: string) => defineComponent({ render: () => h('p', { 'data-body': id }) });

beforeAll(() => {
  settingsTabs.splice(0);
  settingsTab({ id: 'general', label: 'Allgemein', g: 'IconTabGeneral', group: 'personal', order: 10, component: body('general') });
  settingsTab({ id: 'look', label: 'Aussehen', g: 'IconTabLook', group: 'personal', order: 20, component: body('look') });
  settingsTab({ id: 'security', label: 'Konto', g: 'IconTabSecurity', group: 'personal', order: 30, component: body('security'), hidden: () => host.desktop });
  settingsTab({ id: 'users', label: 'Benutzer', g: 'IconAccounts', group: 'access', order: 70, component: body('users'), hidden: () => host.desktop });
});

let unmount = () => {};
afterEach(() => {
  unmount();
  document.body.innerHTML = '';
  host.desktop = false;
  applyLayout('cards');
});

async function open(arg?: string) {
  const el = document.createElement('div');
  document.body.append(el);
  const app = createApp(SettingsPage, { arg });
  app.mount(el);
  unmount = () => app.unmount();
  await nextTick();
}
const pages = () => [...document.querySelectorAll<HTMLElement>('.glim-settings-nav :is(a, button)')];
const names = () => pages().map((p) => p.textContent?.trim());
const shown = () => document.querySelector<HTMLElement>('[data-body]')?.dataset.body;

describe('the settings in the desktop app', () => {
  it('leave out the pages about signing in and other people, Allgemein and Aussehen first', async () => {
    host.desktop = true;
    await open();
    expect(names()).toEqual(['Allgemein', 'Aussehen']);
  });

  it('open Allgemein for a link to a page they leave out', async () => {
    host.desktop = true;
    await open('users');
    expect(shown()).toBe('general');
  });

  it('keep every page in the container', async () => {
    await open('users');
    expect(names()).toEqual(['Allgemein', 'Aussehen', 'Konto', 'Benutzer']);
    expect(shown()).toBe('users');
    expect(settingsShown.id).toBe('users');
  });
});

describe('the settings pages', () => {
  it('stand under their group titles without cards', async () => {
    applyLayout('flat');
    await open('look');
    expect([...document.querySelectorAll('.glim-settings-group-title')].map((t) => t.textContent)).toEqual(['Persönlich', 'Zugriff']);
  });

  it('name themselves in a bubble', async () => {
    await open('general');
    expect(pages().map((p) => p.dataset.tip)).toEqual(['Allgemein', 'Aussehen', 'Konto', 'Benutzer']);
  });

  it('mark the open page', async () => {
    await open('look');
    expect(pages().filter((p) => p.getAttribute('aria-current') === 'page').map((p) => p.textContent?.trim())).toEqual(['Aussehen']);
  });

  it('go to a page through the app when one is picked', async () => {
    await open('general');
    pages()[3]!.click();
    expect([view.id, view.arg]).toEqual(['settings', 'users']);
  });

  it('leave a phone the list alone once its back link is taken, and keep the page that was open', async () => {
    await open('look');
    document.querySelector<HTMLElement>('.glim-settings-back')!.click();
    expect([view.id, view.arg]).toEqual(['settings', '']);
    unmount();
    await open('');
    expect(document.querySelector('.glim-settings')!.hasAttribute('data-root')).toBe(true);
    expect(shown()).toBe('look');
    expect(settingsShown.id).toBe('');
  });
});

describe('the settings moving', () => {
  async function openAt(arg: string) {
    const at = ref(arg), el = document.createElement('div');
    document.body.append(el);
    const app = createApp({ render: () => h(SettingsPage, { arg: at.value }) });
    app.mount(el);
    unmount = () => app.unmount();
    await nextTick();
    return at;
  }
  const col = () => document.querySelector<HTMLElement>('#settings-col')!;

  it('slide the content in from the side of the page picked, the trailing side for one further down', async () => {
    const at = await openAt('look');
    at.value = 'users';
    await nextTick();
    expect(col().classList).toContain('glim-tab-slide');
    expect(col().style.getPropertyValue('--tab-dir')).toBe('1');
    at.value = 'general';
    await nextTick();
    expect(col().style.getPropertyValue('--tab-dir')).toBe('-1');
  });
});

describe('the labels of the settings pages', () => {
  const shell = sheets().find((s) => s.file === 'styles/shell.css')!.css;
  const beside = shell.slice(shell.indexOf('@container glim-settings (width >= 36rem)'));

  it('follow the tabs axis only beside the page, so a phone list keeps its words', () => {
    expect(shell.match(/data-labels-tabs/g)?.length).toBe(beside.match(/data-labels-tabs/g)?.length);
  });

  it('hide their words without taking them from a screen reader when glyphs show alone', () => {
    expect(beside).toMatch(/\[data-labels-tabs="glyph"\][^{]*:is\(\.glim-sel-tile-label, \.glim-nav-label\)[^{]*\{\s*position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset\(50%\)/);
    expect(beside).not.toMatch(/data-labels-tabs="glyph"\][^{]*label\)\s*\{\s*display: none/);
  });

  it('drop the glyph when words show alone', () => {
    expect(beside).toMatch(/\[data-labels-tabs="text"\] \.glim-settings-nav :is\(a, button\) > svg:first-child \{ display: none; \}/);
  });
});
