# Troubleshooting

Most problems come down to a mapping, a permission or a proxy setting.

## First look {#first}

**Settings > Info** shows the version, whether an update is out, and whether the helper programs are there.

![Settings, Info: the version, updates, the helper programs rclone, ffmpeg, 7-Zip, MuPDF and Ghostscript, and the help card with GitHub, Discord, handbook and bug report.](assets/screenshots/info.png)

## Common problems {#common}

??? question "I see no files, or only some shares"
    CannonCommander shows the folders below `/mnt/user`, so check that `/mnt` is mapped into the container. On another server, add your folders under **Settings > Sources**, see [Folders](configuration/folders.md).

??? question "A disk or pool is missing"
    Disks and pools are for admins only. Add one under **Settings > Sources** to browse it. On Unraid the `/mnt` mapping needs the access mode **RW/Slave**, or disks mounted later stay invisible.

??? question "Permission denied when copying or deleting"
    The server writes as `PUID:PGID`, so this user needs write access to the folder, see [Permissions](configuration/permissions.md). **Tools > Set permissions the Unraid way** hands back files a container wrote as root.

??? question "Files I wrote cannot be changed over SMB"
    Keep `UMASK` at `000` on Unraid, so new files match the share's rights.

??? question "A remote does not mount"
    The container needs `/dev/fuse` and `SYS_ADMIN`. On Debian and Ubuntu also `--security-opt apparmor:unconfined`. See [Remote storage](remote-storage.md#needs).

??? question "The list does not update, jobs seem stuck"
    The live updates use server-sent events. Turn off response buffering in your reverse proxy, see [Reverse proxy](configuration/reverse-proxy.md).

??? question "WebDAV or passkeys fail behind the proxy"
    The proxy has to pass the `Host` header on unchanged.

??? question "Windows will not map the WebDAV drive"
    Windows Explorer maps WebDAV only over https. See [WebDAV](integrations/webdav.md).

??? question "No passkey can be added here"
    Browsers tie a passkey to a domain name with a trusted certificate. Open CannonCommander through its https address.

??? question "Share links point to the wrong address"
    Set `externalUrl` in `config.yaml`, see [Reverse proxy](configuration/reverse-proxy.md#config).

??? question "Videos do not play"
    Turn on **Play videos in the browser** under **Settings > File list** to convert MKV and similar formats while they play.

??? question "The desktop app does not update"
    Look at `update.log` in the app's [data folder](desktop-app.md#data). On Windows, the copy installed for all users logs to `%ProgramData%\CannonCommander\update.log`. The Flatpak updates through `flatpak update` only.

??? question "I forgot my password"
    Click **Forgot password?** on the sign-in page and take the code from the container log, see [Forgot the password](access/sign-in.md#reset). Another admin can also set a new password for you under **Settings > Users & groups**.

## The activity log {#activity}

**Go > Activity** lists who did what and when: copies, renames, uploads, shares, sign-ins, deletes and new tokens.

![The activity log: seven entries with what, who, the kind and when, such as a copy, a rename, an upload and a sign-in.](assets/screenshots/activity.png)

## The log {#log}

**Settings > System > Log** sets the level: Errors only, Normal or Detailed. Read it in the container log in Unraid's Docker tab or with `docker logs cannoncommander`. The desktop app writes `cannoncommander.log` in its [data folder](desktop-app.md#data).

## Report a problem {#report}

1. As an admin, click **Bug report** on the help card under **Settings > Info**. It downloads a ZIP with the system and its limits, a five second CPU profile, goroutines and memory, the helper programs, the sources and their index, your settings without secrets, the jobs and the recent log. `manifest.json` lists what was taken out, and `summary.md` says what looks wrong.
2. [Open an issue](https://github.com/junkerderprovinz/cannoncommander/issues) and attach the file.

The log in the ZIP starts at the last start. If the container restarted after the problem, add the lines from `docker logs` too.

Questions are welcome on [Discord](https://discord.gg/derwJMJtb2) and in the [support thread](https://forums.unraid.net/topic/201231-support-junkerderprovinz-cannoncommand/).
