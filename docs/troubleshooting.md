# Troubleshooting

Most problems come down to a mapping, a permission or a proxy setting. Here are the usual ones.

## First look {#first}

**Settings > Info** shows the version, whether an update is out, and whether the helper programs are there.

![Settings, Info: the version, updates, the helper programs ffmpeg, 7-Zip and MuPDF, and the help card with GitHub, email, handbook and bug report.](assets/screenshots/info.png)

## Common problems {#common}

??? question "I see no files, or only some shares"
    CannonCommander shows the folders below `/mnt/user`. Check that `/mnt` is mapped into the container. On another server, add your folders under **Settings > Sources**, see [Folders](configuration/folders.md).

??? question "A disk or pool is missing"
    Disks and pools are for admins only. To browse one, add it under **Settings > Sources**. On Unraid the `/mnt` mapping needs the access mode **RW/Slave**, otherwise disks mounted later stay invisible.

??? question "Permission denied when copying or deleting"
    The server writes as `PUID:PGID`. Check that this user may write in the folder, see [Permissions](configuration/permissions.md). Files a container wrote as root can be handed back with **Tools > Set permissions the Unraid way**.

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
    Switch on **Play videos in the browser** under **Settings > File list**. It converts MKV and similar formats while they play.

??? question "I forgot my password"
    Click **Forgot password?** on the sign-in page and take the code from the container log. See [Forgot the password](access/sign-in.md#reset) for the steps and what the reset ends. Another admin can also set a new password for you under **Settings > Users & groups**.

## The activity log {#activity}

**Go > Activity** lists who did what and when: copies, renames, uploads, shares, sign-ins, deletes and new tokens.

![The activity log: seven entries with what, who, the kind and when, such as a copy, a rename, an upload and a sign-in.](assets/screenshots/activity.png)

## The log {#log}

**Settings > System > Log** switches between Errors only, Normal and Detailed. The container log in Unraid's Docker tab, or `docker logs cannoncommander`, shows it.

## Report a problem {#report}

1. As an admin, open **Settings > Info** and click **Bug report** on the help card. It copies a text with what looks wrong at the top, then the system and its limits, the busiest functions of a one second CPU profile, goroutines and memory, the helper programs, the sources and their index, your settings with every secret removed, the jobs and the recent log. It fits one GitHub issue, and each part sits folded under its own heading. Below the summary it lists what was left out.
2. [Open an issue](https://github.com/junkerderprovinz/cannoncommander/issues) and paste the report.

Paths and file names stay in the report. If one is private, look through the jobs and the log before you post it.

The log covers this process since its last start. If the container restarted after the problem, add the lines from `docker logs` too.

Questions are welcome in the [support thread](https://forums.unraid.net/topic/201231-support-junkerderprovinz-cannoncommand/).
