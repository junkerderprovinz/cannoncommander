# Unraid

The Unraid template sets everything up for a normal server. The defaults are fine, so installing takes a minute.

## Install it {#install}

1. Open the **Apps** tab in Unraid. It is the [Community Applications](https://ca.unraid.net/apps?q=cannoncommander) store.
2. Search for **CannonCommander** and click **Install**.
3. Leave the fields as they are and click **Apply**.
4. When the container runs, click its icon in the **Docker** tab and pick **WebUI**, or open `http://<your server>:8480`.

You land in the two panels, with your user shares on both sides:

![The two panels after the install: downloads on the left, backups on the right.](../assets/screenshots/panels-dark.png#only-dark)
![The two panels after the install: downloads on the left, backups on the right.](../assets/screenshots/panels-light.png#only-light)

## What the template maps {#mappings}

| Field | In the container | Why |
|---|---|---|
| WebUI Port | `80`, shown as `8480` | The interface |
| Config | `/config` | Settings, database, thumbnails, rclone's configuration |
| Storage | `/mnt`, access mode **RW/Slave** | Your shares, disks and pools. Slave lets disks mounted later show up too |
| FUSE | `/dev/fuse` | Mounting [remote storage](../remote-storage.md) |
| Unraid state | `/var/local/emhttp`, read only | Disks, pools and shares as Unraid sees them |
| Unraid settings | `/boot/config`, read only | Share settings, for placing files and for permissions |

The variables `PUID`, `PGID` and `UMASK` are explained under [Permissions](../configuration/permissions.md).

The advanced view has more fields, off or empty until you need them: **Docker socket**, **Docker templates** and **Compose stacks** for the [storeroom](../configuration/unraid.md#storeroom) and the [office servers](../integrations/office.md#connect), and **Unraid write access**, **emhttpd socket** and **Unraid notifications** for [spinning disks down and notifications](../configuration/unraid.md#write).

!!! tip "Next step"
    Everyone who reaches port 8480 can do everything in CannonCommander until you set a password. Set one before others can reach it: [First start](first-start.md).
