import type { SignInReauth, SignInReauthState } from '@glimstone/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { winStack } from '@/core/windows';
import { askForPassword } from './reauth';

// The question as the kit keeps it: a password that is not "geheim" comes back refused.
function question() {
  let st: SignInReauthState = { asking: false, password: '', busy: false, error: null, refused: 0 };
  const heard = new Set<() => void>();
  const update = (change: Partial<SignInReauthState>) => { st = { ...st, ...change }; heard.forEach((fn) => fn()); };
  const answers: boolean[] = [];
  const reauth: SignInReauth = {
    state: () => st,
    subscribe: (fn) => { heard.add(fn); return () => heard.delete(fn); },
    set: (password) => update({ password, error: null }),
    async submit() {
      if (st.password === 'geheim') { answers.push(true); update({ asking: false, password: '' }); } else update({ error: 'wrongPassword', refused: st.refused + 1 });
    },
    cancel: () => { answers.push(false); update({ asking: false, password: '' }); },
  };
  return { reauth, answers, ask: () => update({ asking: true }) };
}

const top = () => winStack.at(-1)!;
const typed = (text: string) => { (top().props!.st as { name: string }).name = text; };
const verb = () => top().foot.find((f) => f.primary)!;
const tick = () => new Promise((r) => setTimeout(r, 0));
let stop = () => {};

beforeEach(() => {
  winStack.splice(0);
});
afterEach(() => stop());

describe('the password question', () => {
  it('opens a house window with a password field once a change waits for the password', () => {
    const q = question();
    stop = askForPassword(q.reauth, () => 'jdp');
    expect(winStack).toHaveLength(0);
    q.ask();
    expect(top()).toMatchObject({ house: 'name', props: { head: 'Bestätige kurz dein Passwort', kind: 'password', st: { name: '' } } });
    expect((top().props!.tag as (v: string) => string)('geheim')).toBe('jdp');
  });

  it('keeps the window open on a wrong password and says so at the field until it is changed', async () => {
    const q = question();
    stop = askForPassword(q.reauth, () => 'jdp');
    q.ask();
    typed('falsch');
    expect(verb().run!(document.body)).toBe(false);
    await tick();
    expect(winStack).toHaveLength(1);
    expect(top().props!.st).toMatchObject({ taken: true, why: 'Das Passwort stimmt nicht.' });
    expect(verb().disabled).toBe(true);
    typed('geheim');
    expect(verb().disabled).toBe(false);
  });

  it('closes once the password is right and the change goes on', async () => {
    const q = question();
    stop = askForPassword(q.reauth, () => 'jdp');
    q.ask();
    typed('geheim');
    verb().run!(document.body);
    await tick();
    expect(winStack).toHaveLength(0);
    expect(q.answers).toEqual([true]);
  });

  it('calls the change off when the window is closed', () => {
    const q = question();
    stop = askForPassword(q.reauth, () => 'jdp');
    q.ask();
    top().close();
    expect(q.answers).toEqual([false]);
    expect(winStack).toHaveLength(0);
  });
});
