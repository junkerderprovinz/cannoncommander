# Signing in

Until an account has a password, everyone who reaches CannonCommander is an admin. Once a password is set, every visitor signs in first.

## Turn on the sign-in {#on}

Click **Set a password** under **Settings > Account & security**, see [First start](../getting-started/first-start.md#password). From then on everyone sees the sign-in page:

![The sign-in page: the logo, the name anna typed in, a password field, the Sign in button and Forgot password?.](../assets/screenshots/sign-in.png)

With a single account it asks only for the password, with more it asks for the name too.

## Account & security {#account}

The **Sign-in** card has a button for each way in: **Set a password**, **Set up two-factor** and **Add a passkey**. Each becomes a row once it is set up. Below follow **Sessions**, **API tokens** and **Sign-in services**.

![Account & security with a password: the Sign-in card with the password, the password check on changes, two-factor authentication on with 8 recovery codes left, and two passkeys.](../assets/screenshots/account.png)

## Change or remove the password {#change}

Both ask for your current password.

- **Change** sets a new one. Any length works, but under 12 characters the page warns that it is short. Every other session ends.
- **Remove password** opens CannonCommander to everyone again. Only the owner has it, and only while no other account has a password. Two-factor authentication, passkeys, API tokens and sign-in services go with it.

## Password check on changes {#ask}

Some changes need a sign-in from the last 10 minutes, or 5 when you signed in through a sign-in service:

- a new API token, passkey or MCP key
- setting up two-factor authentication or making new recovery codes
- adding or changing a sign-in service, its test sign-in, and turning the service from `config.yaml` back on
- for admins, a new account or another account's password

If your sign-in is older, CannonCommander asks for your password, and typing it counts as signing in again. Signing out the other sessions, changing your password or switching two-factor does not count. With **Ask for the password on changes** off, you are sent to sign in again instead. The (i) next to the switch lists the same changes.

## Sessions {#sessions}

The **Sessions** card lists every signed-in browser with how it signed in, its address and when it was last seen. **Sign out all others** ends every session but this one. [API tokens](tokens.md) keep working.

A session lasts 30 days, or ends after 7 days without a visit.

## Wrong passwords {#limit}

- After five wrong passwords for one name, each further try waits longer, up to a minute, so a stranger cannot lock you out for good.
- After ten wrong tries from one address, that address waits 15 minutes.

Behind a reverse proxy, tell CannonCommander which proxy to trust so it sees the real address, see [Reverse proxy](../configuration/reverse-proxy.md).

## Forgot the password {#reset}

1. Click **Forgot password?** on the sign-in page.
2. Open the container log. On Unraid, click the container's icon in the Docker tab and pick **Logs**. The newest line that says `signin: someone asked to reset the password` ends with the code, such as `code=K7QM-3XRP-9DTA`.
3. Within 10 minutes, enter the code, your name and a new password twice, then click **Set password**. With a single account there is no name to enter.

Asking again within a minute prints no new code. A new code leaves the earlier ones valid, so a stranger who clicks the link cannot spoil yours. After five wrong codes, that address waits 10 minutes.

Whoever knew the old password may have left a way in, so the reset also:

- ends every session and API token, for all accounts
- removes your passkeys, two-factor authentication and links to sign-in services
- pauses sign-in services until you turn them on again

Another admin can also set a new password for you under **Settings > Users & groups**.

## Sign-in services {#sso}

People can also sign in through Pocket ID, authentik, Authelia, Keycloak, Kanidm, Zitadel or any other OpenID Connect service, set up as described in [Sign-in services](../configuration/oidc.md). The sign-in page then shows its button:

![The sign-in page with the Pocket ID button below the password sign-in.](../assets/screenshots/sign-in-oidc.png)
