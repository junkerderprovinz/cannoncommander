import { afterEach, describe, expect, it, vi } from 'vitest';
import { type App, createApp, h, nextTick } from 'vue';
import { addMessages } from '@/i18n';
import usedbyDe from '@/features/usedby/de.json';
import usedbyEn from '@/features/usedby/en.json';
import HouseBody from './HouseBody.vue';
import { end, scene } from './scenes';

addMessages('usedby', { de: usedbyDe, en: usedbyEn });

let app: App | undefined;
afterEach(() => { app?.unmount(); app = undefined; });
function mount(props: InstanceType<typeof HouseBody>['$props'], slot?: () => unknown) {
  const root = document.body.appendChild(document.createElement('div'));
  app = createApp({ render: () => h(HouseBody, props, slot ? { default: slot } : undefined) });
  app.mount(root);
  return {
    find: (sel: string) => root.querySelector<HTMLElement>(sel),
    findAll: (sel: string) => [...root.querySelectorAll<HTMLElement>(sel)],
  };
}
const route = () => ({ from: end('folder', 7), to: end('folder'), fromLabel: 'Urlaub 2026', toLabel: 'Archiv 2026' });

describe('the body of a house window', () => {
  it('leads with the question and its quieter line under the picture', () => {
    const w = mount({ head: 'Papierkorb leeren?', sub: '24 Einträge, 3,2 GB.', art: scene('purge') });
    expect(w.find('.house-stage svg')).not.toBeNull();
    expect(w.find('.house-head')!.textContent?.trim()).toBe('Papierkorb leeren?');
    expect(w.find('.house-sub')!.textContent?.trim()).toBe('24 Einträge, 3,2 GB.');
  });

  it('shows a route with both ends named and fills its way as the job goes', () => {
    const w = mount({ head: 'Wird kopiert', route: route(), phase: 'running', pct: 42 });
    expect(w.findAll('.house-end figcaption').map((f) => f.textContent?.trim())).toEqual(['Urlaub 2026', 'Archiv 2026']);
    expect(w.find('.house-fill')!.getAttribute('style')).toContain('--pct: 42%');
  });

  it('keeps the way empty while it still asks', () => {
    const w = mount({ head: '7 Dateien kopieren?', route: route(), phase: 'ask', pct: 42 });
    expect(w.find('.house-fill')!.getAttribute('style')).toContain('--pct: 0%');
  });

  it('lands a seal on the goal once the job is through', () => {
    const w = mount({ head: 'Kopiert', route: route(), phase: 'done', pct: 100 });
    expect(w.findAll('.house-end')[1]!.querySelector('[data-part="seal"]')).not.toBeNull();
  });

  it('crosses out the goal only when it has no room left', () => {
    const roomy = mount({ head: '7 Dateien kopieren?', route: route() });
    expect(roomy.findAll('.house-end:last-child .house-pic')).toHaveLength(1);
    app!.unmount();
    const full = mount({ head: '7 Dateien kopieren?', route: route(), full: true });
    expect(full.findAll('.house-end:last-child .house-pic')).toHaveLength(2);
  });

  it('marks where a job broke off', () => {
    const w = mount({ head: 'Abgebrochen', route: route(), phase: 'failed', pct: 43 });
    expect(w.find('.house-break [data-part="broke"]')).not.toBeNull();
  });

  it('closes its window from the cross in the corner', async () => {
    const close = vi.fn();
    const w = mount({ head: 'Neu starten?', art: scene('restart'), close });
    w.find('.house-x')!.click();
    await nextTick();
    expect(close).toHaveBeenCalledOnce();
  });

  it('carries the fields of its window below the question', () => {
    const w = mount({ head: 'Neuer Ordner', art: scene('restart') }, () => h('input', { id: 'name' }));
    expect(w.find('.house-main #name')).not.toBeNull();
  });

  it('sets the fields of a form below the picture of what it changes', () => {
    const w = mount({ head: 'Spalten', art: scene('columns'), layout: 'form' }, () => h('input', { id: 'q' }));
    expect(w.find('.house--form .house-stage [data-part="table"]')).not.toBeNull();
    expect(w.find('.house--form .house-main #q')).not.toBeNull();
  });

  it('names the containers and VMs that use what it would take away', () => {
    const w = mount({
      head: 'Urlaub in den Papierkorb legen?', route: route(), users: [
        { kind: 'container', name: 'plex', state: 'running', at: '/config' },
        { kind: 'vm', name: 'Windows 11', state: 'stopped', at: '/mnt/user/domains/Windows 11/vdisk1.img' },
      ],
    });
    expect(w.find('.in-use b')!.textContent).toBe('Wird genutzt von');
    expect(w.findAll('.in-use li').map((li) => li.textContent)).toEqual(['Container plex, als /config', 'VM Windows 11, /mnt/user/domains/Windows 11/vdisk1.img']);
  });

  it('counts the rest of a long list of users in one line', () => {
    const users = ['a', 'b', 'c', 'd', 'e', 'f'].map((name) => ({ kind: 'container' as const, name, at: '/data' }));
    const w = mount({ head: 'Daten verschieben?', route: route(), users });
    expect(w.findAll('.in-use li').map((li) => li.textContent)).toEqual(['Container a, als /data', 'Container b, als /data', 'Container c, als /data', '3 weitere']);
  });

  it('adds nothing while nobody uses it', () => {
    const w = mount({ head: 'Urlaub in den Papierkorb legen?', route: route(), users: [] });
    expect(w.find('.in-use')).toBeNull();
  });
});
