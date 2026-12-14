import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type App, createApp, defineComponent, h, nextTick, reactive } from 'vue';
import WindowHost from '@/core/WindowHost.vue';
import { winStack } from '@/core/windows';
import { houseName, type NameAsk } from './name';
import { made } from './scenes';

let app: App;
const field = () => document.querySelector<HTMLInputElement>('.win-house--name input')!;
const verb = () => [...document.querySelectorAll<HTMLButtonElement>('.glim-window button')].find((b) => b.textContent?.trim() === 'Anlegen')!;
async function type(value: string) {
  field().value = value;
  field().dispatchEvent(new Event('input'));
  await nextTick();
}
const open = async (more: Partial<NameAsk> = {}) => {
  const run = vi.fn();
  houseName({
    head: 'Neuer Ordner', value: 'Neuer Ordner', art: (taken) => made('newfolder', taken), verb: 'Anlegen', g: 'IconFolderAdd',
    taken: (name) => name === 'Rechnungen', takenText: 'Diesen Namen gibt es hier schon', run, ...more,
  });
  await nextTick();
  return run;
};

beforeEach(() => {
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  winStack.splice(0);
  app = createApp({ render: () => h(WindowHost) });
  app.mount(document.body.appendChild(document.createElement('div')));
});
afterEach(() => {
  app.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('a house name window', () => {
  it('shows what it makes with the name on it as it is typed', async () => {
    await open({ sub: '5 Objekte kommen gleich hinein.' });
    expect(document.querySelector('.house-head')!.textContent?.trim()).toBe('Neuer Ordner');
    expect(document.querySelector('.house-sub')!.textContent?.trim()).toBe('5 Objekte kommen gleich hinein.');
    expect(document.querySelector('.house-stage svg')).not.toBeNull();
    await type('Sommer');
    expect(document.querySelector('.house-tag')!.textContent?.trim()).toBe('Sommer');
  });

  it('runs with the trimmed name once the verb is pressed', async () => {
    const run = await open();
    await type('  Sommer ');
    verb().click();
    await nextTick();
    expect(run).toHaveBeenCalledWith('Sommer');
    expect(winStack).toHaveLength(0);
  });

  it('takes the name on Enter in the field', async () => {
    const run = await open();
    await type('Sommer');
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await nextTick();
    expect(run).toHaveBeenCalledWith('Sommer');
  });

  it('crosses a taken name out, says why at the field and holds the verb back', async () => {
    const run = await open();
    await type('Rechnungen');
    expect(document.querySelector('.house-tag--bad')).not.toBeNull();
    expect(document.querySelector('.house-stage [data-part="taken"]')).not.toBeNull();
    expect(document.querySelector('[data-glim="FieldError"]')!.textContent?.trim()).toBe('Diesen Namen gibt es hier schon');
    expect(verb().disabled).toBe(true);
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await nextTick();
    expect(run).not.toHaveBeenCalled();
    await type('Rechnungen 2026');
    expect(verb().disabled).toBe(false);
    expect(document.querySelector('.house-tag--bad')).toBeNull();
  });

  it('lets a rename keep the name the entry already has', async () => {
    await open({ value: 'Rechnungen', old: 'Rechnungen' });
    expect(verb().disabled).toBe(false);
    expect(document.querySelector('.house-tag--bad')).toBeNull();
  });

  it('finds no fault with a field that is still empty', async () => {
    await open({ value: '', taken: () => 'Das passt so nicht' });
    expect(document.querySelector('[data-glim="FieldError"]')).toBeNull();
    expect(verb().disabled).toBe(true);
  });

  it('holds the verb back while the field is empty', async () => {
    await open();
    await type('   ');
    expect(verb().disabled).toBe(true);
  });

  it('says why a value cannot stand when the check gives its own reason', async () => {
    await open({ taken: (name) => (name === 'x' ? 'Das passt so nicht' : false) });
    await type('x');
    expect(document.querySelector('[data-glim="FieldError"]')!.textContent?.trim()).toBe('Das passt so nicht');
    expect(document.querySelector('.house-tag--bad')).not.toBeNull();
    expect(verb().disabled).toBe(true);
  });

  it('stays open while the run holds on to it', async () => {
    await open({ run: () => false });
    await type('Sommer');
    verb().click();
    await nextTick();
    expect(winStack).toHaveLength(1);
  });

  it('shows on the tag what it is given for the value', async () => {
    await open({ tag: (name) => `${name}.lnk` });
    await type('Sommer');
    expect(document.querySelector('.house-tag')!.textContent?.trim()).toBe('Sommer.lnk');
  });

  it('tells whoever opened it that it closed', async () => {
    const closed = vi.fn();
    await open({ closed });
    document.querySelector<HTMLButtonElement>('.house-x')!.click();
    await nextTick();
    expect(closed).toHaveBeenCalledOnce();
  });

  it('draws fields under the name and holds the verb back while they find fault', async () => {
    const extra = reactive({ folder: '/home/jdp' });
    const Below = defineComponent({ props: ['extra', 'value'], setup: (p) => () => h('p', { class: 'below' }, `${p.extra.folder} ${p.value}`) });
    await open({ below: Below, extra: { extra }, held: () => !extra.folder });
    await type('Sommer');
    expect(document.querySelector('.below')!.textContent).toBe('/home/jdp Sommer');
    expect(verb().disabled).toBe(false);
    extra.folder = '';
    await nextTick();
    expect(verb().disabled).toBe(true);
    expect(document.querySelector('.house-stage [data-part="taken"]')).not.toBeNull();
  });

  it('puts a component at the start of the foot', async () => {
    const Start = defineComponent({ setup: () => () => h('button', { class: 'more' }, 'Erweitert') });
    await open({ start: Start });
    expect(document.querySelector('.glim-modal-foot .more')).not.toBeNull();
  });

  it('follows a sub that changes with the fields', async () => {
    const extra = reactive({ folder: '/home/jdp' });
    await open({ sub: () => `Kommt nach ${extra.folder}.` });
    expect(document.querySelector('.house-sub')!.textContent?.trim()).toBe('Kommt nach /home/jdp.');
    extra.folder = '/mnt/user';
    await nextTick();
    expect(document.querySelector('.house-sub')!.textContent?.trim()).toBe('Kommt nach /mnt/user.');
  });

  it('closes from the cross without running', async () => {
    const run = await open();
    document.querySelector<HTMLButtonElement>('.house-x')!.click();
    await nextTick();
    expect(run).not.toHaveBeenCalled();
    expect(winStack).toHaveLength(0);
  });
});

describe('the name field', () => {
  const selected = async (value: string, stem?: boolean) => {
    await open({ value, stem });
    await new Promise((r) => setTimeout(r, 0));
    return [field().selectionStart, field().selectionEnd];
  };

  it('starts with the whole name selected', async () => {
    expect(await selected('Brief an Oma.odt')).toEqual([0, 16]);
  });

  it('selects the part before the extension when asked to', async () => {
    expect(await selected('Citizen Vigilante (2026).mkv', true)).toEqual([0, 24]);
  });

  it('keeps a name without a real extension selected as a whole', async () => {
    expect(await selected('Mr. Robot (2015)', true)).toEqual([0, 16]);
  });

  it('puts its own label over the field', async () => {
    await open({ label: 'Zeile' });
    expect(document.querySelector('.house-field')!.textContent).toContain('Zeile');
  });

  it('brings up the digits for a number', async () => {
    await open({ kind: 'number', value: '12' });
    expect(field().getAttribute('inputmode')).toBe('numeric');
  });

  it('hides a password as it is typed', async () => {
    await open({ kind: 'password', value: '' });
    expect(field().type).toBe('password');
    expect(field().getAttribute('autocomplete')).toBe('current-password');
  });

  it('starts with the focus in the field', async () => {
    await open();
    await new Promise((r) => setTimeout(r, 0));
    expect(document.activeElement).toBe(field());
  });
});
