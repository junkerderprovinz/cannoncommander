import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import { host } from '@/core/host';
import { addMessages } from '@/i18n';
import AboutCard from './AboutCard.vue';
import de from './de.json';
import { PAYPAL_PAGE } from './donate';

beforeAll(() => addMessages('config', { de }));

let app: ReturnType<typeof createApp> | undefined;
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = '';
  Object.assign(host, { desktop: false, os: '' });
});

async function mount() {
  app = createApp(AboutCard);
  app.mount(document.body.appendChild(document.createElement('div')));
  await nextTick();
}
const give = () => [...document.querySelectorAll<HTMLButtonElement>('.glim-about-give button')];
async function press(label: string) {
  give().find((b) => b.getAttribute('aria-label') === label)!.click();
  for (let i = 0; i < 3; i++) await nextTick();
}

describe('the About card', () => {
  it('is titled About and offers coffee, PayPal and crypto in one row of README buttons', async () => {
    await mount();
    expect(document.querySelector('.glim-notch-card > .glim-panel-heading h2')?.textContent?.trim()).toBe('Über');
    expect(give().map((b) => b.getAttribute('aria-label'))).toEqual([de.info.coffeeButton, 'PayPal', de.info.crypto]);
    expect([...document.querySelectorAll('.glim-about-give > .glim-readme-btn-unit')].map((u) => [...u.classList].find((c) => c.startsWith('glim-tile-'))))
      .toEqual(['glim-tile-coffee', 'glim-tile-paypal', 'glim-tile-bitcoin']);
  });

  it('opens each way to give in a window of its own that closes on Escape', async () => {
    await mount();
    for (const [label, name] of [[de.info.coffeeButton, 'CoffeeDialog'], [de.info.crypto, 'CryptoDonateDialog'], ['PayPal', 'PaypalDialog']] as const) {
      await press(label);
      expect(document.querySelector('.glim-modal-backdrop [data-glim]')?.getAttribute('data-glim'), label).toBe(name);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await nextTick();
      expect(document.querySelector('.glim-modal-backdrop'), label).toBeNull();
    }
  });

  it('keeps Lightning under Bitcoin, with a code to scan', async () => {
    await mount();
    await press(de.info.crypto);
    const networks = [...document.querySelectorAll('.glim-give-network')].map((n) => n.textContent?.trim());
    expect(networks).toEqual(['Bitcoin', 'Lightning']);
    expect(document.querySelector('.glim-give-well svg')).not.toBeNull();
  });

  it('takes an amount of the person\'s own once they pick another one', async () => {
    await mount();
    await press('PayPal');
    const field = () => document.querySelector<HTMLInputElement>('.glim-give-free input');
    const choose = async (label: string) => {
      [...document.querySelectorAll<HTMLElement>('.glim-give-amounts button')].find((b) => b.textContent?.trim() === label)!.click();
      for (let i = 0; i < 3; i++) await nextTick();
    };
    expect(field()).toBeNull();
    await choose(de.info.otherAmount);
    field()!.value = '12';
    field()!.dispatchEvent(new Event('input'));
    await nextTick();
    expect(field()!.value).toBe('12');
    await choose('10 €');
    expect(field()).toBeNull();
    await choose(de.info.otherAmount);
    expect(field()!.value).toBe('12');
  });

  it('sends PayPal to the browser in a desktop window that opens no popups', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    try {
      Object.assign(host, { desktop: true, os: 'darwin' });
      await mount();
      await press('PayPal');
      expect(open).toHaveBeenCalledWith(PAYPAL_PAGE, '_blank', 'noopener');
      expect(document.querySelector('.glim-modal-backdrop')).toBeNull();
    } finally {
      open.mockRestore();
    }
  });
});
