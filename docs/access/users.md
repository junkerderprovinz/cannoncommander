# Users and groups

Give each person an account of their own, with a role and a folder they stay inside.

![Settings, Users & groups: Junker der Provinz as admin, Anna as user in the photos, Guest read only in the movies, and the groups admins and family.](../assets/screenshots/users.png)

## Add a user {#add}

1. Open **Settings > Users & groups** and click **Add a user**.
2. Fill in:
    - **Sign-in name**: lower case letters, such as `lena`.
    - **Display name**: how the name shows in the interface.
    - **Role**: Admin, User or Read only.
    - **Area**: the folder this person sees, with everything below it.
    - **Groups**: switch on the groups the person belongs to.
    - **Password**: typed twice. Any length works, and under 12 characters the window tells you it is short.
3. Click **Add**.

![The window Add a user: sign-in name lena, display name Lena, the role User, the area /mnt/user, the groups and the password.](../assets/screenshots/user-add.png)

## Roles {#roles}

| Role | May |
|---|---|
| Admin | Everything, the settings included. Sees disks and pools below `/mnt` |
| User | Work with the files in their area: copy, move, rename, delete, share |
| Read only | Look and download |

The owner, the account that set the first password, always stays an admin. Nobody can block or remove it.

## Groups {#groups}

A group bundles people so an [access rule](rules.md) can apply to all of them at once. Click **Add a group**, give it a name and switch on its **Members**. The user's window has the same switches under **Groups**.

## Change a password {#password}

Open the user and click **Set a new one** next to **Password**. The new password signs the person out everywhere. Switch on **Also end tokens and passkeys** to take those away as well. You change your own password under [Account & security](sign-in.md#change).

## Sessions, tokens and passkeys {#access}

Open the user and click **View** next to **Access**. The window lists the person's sessions, API tokens and passkeys. End them one by one, or all at once with **End all access**. The password stays.

## Block a user {#block}

Open the user and switch on **Blocked**. The account signs in nowhere until you switch it off again, and its sessions and API tokens end.

## Remove a user {#remove}

Open **More actions** on the user's row and choose **Remove**. Their files stay where they are, and their share links stop working.

In the desktop app there are no users. It runs for you alone, see [Desktop app](../desktop-app.md).
