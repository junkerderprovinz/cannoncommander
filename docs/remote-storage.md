# Remote storage

SFTP, SMB, WebDAV, S3, the big cloud drives and everything else rclone speaks show up as folders next to your shares. rclone comes with the container.

## Add a remote {#add}

1. Open **Settings > Remotes** and pick a tile: **Cloud** (Nextcloud, Google Drive and many more), **Object storage** (S3, MinIO or Garage) or **Server** (SFTP, SMB or WebDAV).

    ![Settings, Remotes: the tiles Cloud, Object storage and Server, a Google Drive and an SMB share, each with its mount folder, and the mount settings below.](assets/screenshots/remotes.png)

2. Pick the provider, or search for it.

    ![The window for adding a cloud: a search field and a grid of providers, each with its logo.](assets/screenshots/remote-add.png)

3. Fill in the provider's fields. For SFTP that is the server, the user name and a password or key file.
4. Give it a **Name** and check **Mount at**, which must be below `/remotes`.
5. Click **Test**, then **Add**.

![The SFTP form: server 192.168.1.20, user name backup, port, password, key file, folder, then the name and the mount folder.](assets/screenshots/remote-sftp.png)

The remote shows up under **Remotes** in the sidebar. Open it like any folder and copy between it and your shares with ++f5++:

![A Google Drive in the left panel and the documents share in the right one, with gdrive highlighted under Remotes in the sidebar.](assets/screenshots/remote-browse.png)

If rclone fails, the window shows its error in a red notice. A remote that did not mount gets an **Error** badge in the list, and its tooltip says why.

## Providers that sign in through a browser {#token}

Google Drive, OneDrive, Dropbox and a few others sign in through a web page. The server cannot open one, so you make a token on your computer once:

1. Install [rclone](https://rclone.org/install/) on a computer with a browser.
2. In the remote form, click **Sign in with** and the provider's name, then copy the command under **Run on your computer**. It looks like `rclone authorize "drive"`.
3. Run it in a terminal, sign in in the browser that opens and allow access.
4. The terminal prints a token. Paste it into **Token** and click **Use it**.

CannonCommander only gets the token, never your password.

## Mounting and cache {#cache}

The **Mounting** card on the same page:

- **Mount at start** mounts every remote when the container starts.
- **Cache** keeps files on the server for a while, so programs can open them like local files. **Off** saves space, **On writes** suits most uses, **Full** is fastest and takes the most room.
- **At most** limits the cache to 10, 50 or 200 GB.

## Options that start a program {#programs}

The rclone options `ssh`, `bearer_token_command` and `shared_credentials_file` make rclone run a command on the server, so CannonCommander refuses them on new and changed remotes. A remote that already has one is marked **Starts a program**. If you did not set it up yourself, remove it.

## A remote on a folder of this server {#local}

A remote can lead to a folder on the server itself, for example through **Alias** or **Encrypted**. CannonCommander checks every file after rclone has written it, so copying into such a remote is slower than into a cloud. It cannot set its own `encoding`, a cache over it cannot use `tmp_upload_path`, and rclone makes no public links for it, though CannonCommander's own [share links](using/shares.md) work. A remote that leads into CannonCommander's data folder or to the programs it runs is not mounted, see [Security](security.md#how).

## Where things live {#where}

- rclone's configuration: `/config/rclone`.
- The mounts: below `/remotes` inside the container. Neither the server nor other containers see them.

## What the container needs {#needs}

Mounting needs `/dev/fuse` and the `SYS_ADMIN` capability, which the Unraid template sets. On Debian and Ubuntu, Docker's AppArmor profile also has to allow it, see [Other Docker hosts](getting-started/docker.md).

The desktop app has no remotes. Mount them on the server instead.
