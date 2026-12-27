# First start

CannonCommander opens right away as the user `admin`, without a sign-in. Until you set a password, everyone who reaches the port can do everything the admin can, so set one before others can reach it.

On the very first visit a welcome window asks for one window or two. The panels follow your pick at once, and ++ctrl+1++ and ++ctrl+2++ switch later on.

## Set a password {#password}

1. Click **Settings** at the top right.
2. Open **Account & security**. The sign-in card says **No password yet**, with a button for each way in.

    ![Account & security without a password: the card says No password yet, with the button Set a password below.](../assets/screenshots/account-no-password.png)

3. Click **Set a password**, type it and click **Save password**. Any length works, and under 12 characters the page tells you it is short.

    ![The password card with the field New password and the buttons Cancel and Save password.](../assets/screenshots/set-password.png)

From then on everyone signs in. Two-factor authentication and passkeys are set up on the same page, see [Two-factor and passkeys](../access/two-factor.md).

## Add more people {#people}

Under **Settings > Users & groups** you add an account per person, each with a role and a folder of their own. See [Users and groups](../access/users.md).

## Going back to no sign-in {#remove}

**Remove password** on the same page opens CannonCommander again, as long as no other account signs in with a password. Two-factor, passkeys, sign-in services and API tokens go with it. Only do this on a network you trust.

## Next {#next}

- Learn the [panels and tabs](../using/panels.md).
- Copy your first files: [Copy and move](../using/jobs.md).
- Reach it from outside safely: [Reverse proxy](../configuration/reverse-proxy.md).
