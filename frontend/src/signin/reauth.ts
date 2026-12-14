// The password a change waits for, asked in a house window. The kit keeps the question, so the window only follows
// its state: it opens while a change waits and closes once the password is right or the change is called off.
import { type SignInReauth, signInReauthError } from '@glimstone/core';
import { ref } from 'vue';
import type { WinEntry } from '@/core/windows';
import { t } from '@/i18n';
import { houseName } from '@/ui/house/name';
import { checked } from '@/ui/house/scenes';
import { reauthText } from './words';

// The tag under the picture names the account the password is for.
export function askForPassword(reauth: SignInReauth, account: () => string) {
  let w: WinEntry | null = null;
  const refused = ref({ password: '', why: '' });
  const open = () => {
    refused.value = { password: '', why: '' };
    w = houseName({
      head: t('signin.reauth.head'), sub: t('signin.reauth.sub'), value: '', kind: 'password', field: 'reauth-password', label: t('signin.password'),
      verb: t('signin.reauth.confirm'), g: 'IconCheck', art: (bad) => checked('reauth', bad), tag: account,
      taken: (password) => refused.value.password === password && refused.value.why,
      run: (password) => {
        reauth.set(password);
        void reauth.submit();
        return false;
      },
      closed: () => {
        if (!w) return;
        w = null;
        reauth.cancel();
      },
    });
  };
  const follow = () => {
    const st = reauth.state();
    if (st.asking && !w) open();
    if (!st.asking && w) {
      const done = w;
      w = null;
      done.close();
    }
    if (st.error) refused.value = { password: st.password, why: signInReauthError(reauthText(), st.error) ?? '' };
  };
  follow();
  return reauth.subscribe(follow);
}
