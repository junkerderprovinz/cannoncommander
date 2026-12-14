import { afterEach, describe, expect, it } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import Flight from './Flight.vue';

let app: ReturnType<typeof createApp> | undefined;
const flight = ref<{ land: (id: number) => void } | null>(null);
const settle = async () => { for (let i = 0; i < 3; i++) await nextTick(); };

async function show(props: Record<string, unknown>) {
  app = createApp({ render: () => h(Flight, { ref: flight, ...props }) });
  app.mount(document.body.appendChild(document.createElement('div')));
  await settle();
}
afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.innerHTML = '';
});

describe('the way a job takes', () => {
  it('draws both ends and the resting file as house pictures', async () => {
    await show({ moving: false });
    const pics = [...document.querySelectorAll('.jfly svg')];
    expect(pics.length).toBe(3);
    for (const svg of pics) {
      expect(svg.classList.contains('glim-art')).toBe(true);
      expect(svg.querySelectorAll('[fill^="#"], [stroke^="#"]')).toHaveLength(0);
    }
    expect(document.querySelector('.jfly-end--to [data-part="folder"]')).not.toBeNull();
  });

  it('tells the way by its pictures alone, with no name at either end', async () => {
    await show({ moving: true, done: false });
    expect(document.querySelectorAll('.jfly-name')).toHaveLength(0);
    expect(document.querySelector('.jfly')!.textContent!.trim()).toBe('');
  });

  it('draws its ends and the seal in flat fills, with no outline around them', async () => {
    await show({ done: true });
    const lines = [...document.querySelectorAll('.jfly [stroke-width]')].filter((el) => !el.closest('.glim-art-draw'));
    expect(lines).toHaveLength(0);
  });

  it('takes the trash for its goal when the files go there', async () => {
    await show({ moving: false, trash: true });
    expect(document.querySelector('.jfly-end--to [data-part="bin"]')).not.toBeNull();
    expect(document.querySelector('.jfly-end--to [data-part="folder"]')).toBeNull();
  });

  it('gives the goal a beat each time a file lands', async () => {
    await show({ moving: false });
    const tile = () => document.querySelector('.jfly-end--to .jfly-tile')!;
    expect(tile().classList.contains('jfly-caught')).toBe(false);
    flight.value!.land(0);
    await settle();
    expect(tile().classList.contains('jfly-caught')).toBe(true);
  });

  it('shows a finished job as its goal with a green seal, and nothing in flight', async () => {
    await show({ moving: false, done: true });
    expect(document.querySelector('.jfly.done')).not.toBeNull();
    expect(document.querySelector('.jfly-end--to [data-part="seal"] > .glim-art-pop')).not.toBeNull();
    expect(document.querySelector('.jfly-end--to [data-part="tick"] .glim-art-draw')).not.toBeNull();
    expect(document.querySelector('.jfly-rest, .jfly-lane')).toBeNull();
  });

  it('keeps the seal away from a job still under way', async () => {
    await show({ moving: true });
    expect(document.querySelector('[data-part="seal"]')).toBeNull();
  });
});
