# Unraid extras

On Unraid, CannonCommander reads Unraid's own view of the array, so it can warn you before a copy goes wrong.

## What works right away {#always}

- **Cache badges**: files that still wait on the cache show a **Cache** badge, and **View > Only on the cache** lists only those.
- **Sleeping disks**: spun-down disks stay asleep. Disks and pools are never indexed, and a copy that would wake one says so first.
- **Parity check**: copies can wait until a running check is done, see [Copy and move](../using/jobs.md#unraid).
- **Room on the disks**: a copy that would not fit the share's disks is stopped before it starts.
- **Disk share and user share**: a copy that mixes `/mnt/disk1` and `/mnt/user` would destroy the file, so it is stopped.
- **Gather a folder**: **Tools > Gather a folder** moves a folder spread over several disks onto one, so only that disk wakes up for playback. It can also empty a disk before you swap it.

![The Tools menu with Gather a folder, Set permissions the Unraid way and Spin disks down.](../assets/screenshots/menu-tools.png)

## Spin down and notifications {#write}

Spinning disks down and sending Unraid notifications need a socket and files that belong to root, so they are off by default. To turn them on:

1. Edit the container in Unraid and click **Show more settings**.
2. Set **Unraid write access** to `true`.
3. Enter `/var/run/emhttpd.socket` in **emhttpd socket**.
4. For notifications, also enter `/tmp/notifications` in **Unraid notifications**.
5. Apply.

Without the Unraid template, set the variable `CC_UNRAID_SOCKET=true` and map both paths to the same path in the container.

Then **Tools > Spin disks down** works, and **Tell Unraid too** under **Settings > General** sends a notification when a job is done. Only admins see these actions.

!!! warning
    The emhttpd socket controls the whole array. Only switch this on if you trust everyone with an admin account.

## Storeroom {#storeroom}

**Disk usage > Storeroom** lists what nothing on the server uses: templates without a container, compose stacks without containers, appdata folders nothing names, stopped containers nothing manages, unused networks and anonymous volumes, and images no container uses that can be downloaded again. To find them, CannonCommander asks Docker:

1. Edit the container in Unraid and click **Show more settings**.
2. Enter `/var/run/docker.sock` in **Docker socket**.
3. To clear things away as well, turn on [Unraid write access](#write). For templates and compose stacks, also fill in **Docker templates** and **Compose stacks**. Only these two folders become writable, and the rest of `/boot/config` stays read-only.
4. Apply.

CannonCommander's user joins the socket's `docker` group when the container starts, so nothing else is needed.

When in doubt, a folder stays off the list. It shows up only when no container mounts it, no template, stack or plugin mentions it, no container, template or stack has its name, and it has not changed for 30 days. A stack counts as unused only when no container belongs to it, running or stopped.

Everything goes into the storeroom first, and you can bring it back from there. Only images and the build cache are removed for good, because they can be downloaded or built again. CannonCommander shows what it will do and asks first.

The same socket lets the **Office** card find office servers running next to CannonCommander, see [Office files](../integrations/office.md#connect). The move, rename and delete windows also use it to name the containers that use a folder, with the path each one sees it under.

!!! warning
    The Docker socket controls every container. Only map it if you trust everyone with an admin account.
