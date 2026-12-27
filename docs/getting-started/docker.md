# Other Docker hosts

Any Linux server with Docker runs the same container as the Unraid template.

## With Docker Compose {#compose}

1. Make a folder for it and download [compose.yaml](https://raw.githubusercontent.com/junkerderprovinz/cannoncommander/main/compose.yaml) into it.
2. Set `PUID` and `PGID` to the user who owns your files. `id` on the server shows them.
3. Start it:

    ```sh
    docker compose up -d
    ```

4. Open `http://<your server>:8480`.

## With docker run {#run}

```sh
docker run -d --name cannoncommander -p 8480:80 \
  -v /path/to/appdata:/config \
  -v /mnt:/mnt \
  -e PUID=1000 -e PGID=1000 -e UMASK=022 \
  --device /dev/fuse --cap-add SYS_ADMIN \
  --cap-add DAC_READ_SEARCH --cap-add DAC_OVERRIDE \
  --security-opt apparmor:unconfined \
  junkerderprovinz/cannoncommander:latest
```

## Where your files show up {#folders}

CannonCommander shows the folders below `/mnt/user`, the way Unraid lays out its shares. On another server, either map your folders there, such as `-v /srv/data:/mnt/user`, or add them under **Settings > Sources**.

![Settings, Sources: the shares, the cache, a USB stick and the remotes, each with its index.](../assets/screenshots/sources.png)

More on this under [Folders](../configuration/folders.md).

!!! note "Without FUSE"
    Without `--device /dev/fuse` and `SYS_ADMIN` everything works except mounting remote storage. On Debian and Ubuntu, Docker's AppArmor profile blocks FUSE mounts, which is what `apparmor:unconfined` is for.

!!! note "The Docker socket"
    Add `-v /var/run/docker.sock:/var/run/docker.sock`, or uncomment that line in compose.yaml, and CannonCommander finds unused Docker leftovers for the [storeroom](../configuration/unraid.md#storeroom) and the [office servers](../integrations/office.md#connect) running next to it. The socket controls every container, so only map it if you trust everyone with an admin account.

## Synology, QNAP and UGREEN {#nas}

=== "Synology"

    In Container Manager (DSM 7.2 or newer), open **Project** and click **Create**. Pick a folder for CannonCommander and upload compose.yaml. Container Manager does not create missing folders, so create `appdata` in that folder in File Station first.

=== "QNAP"

    In Container Station, open **Applications** and click **Create**. Paste compose.yaml and point `./appdata` at a share, for example `/share/Container/cannoncommander`.

=== "UGREEN"

    In the Docker app of UGOS Pro, open **Project** and click **Create**. Pick a folder for CannonCommander and paste compose.yaml.

Before you start it, change two things in the file:

- Swap `"/mnt:/mnt"` for the folder that holds your shares: `"/volume1:/mnt/user"` on a Synology or UGREEN, `"/share/CACHEDEV1_DATA:/mnt/user"` on a QNAP. One line per share works too, such as `"/volume1/media:/mnt/user/media"`.
- Set `PUID` and `PGID` to your own user's IDs. `id` over SSH shows them. The first user on a Synology is usually 1026 in group 100. With the 1000 from the file, new files belong to another user and you cannot change them over SMB.

If your NAS refuses `/dev/fuse`, `SYS_ADMIN` or `apparmor:unconfined`, delete those lines. Only remote storage stops working.

## Proxmox VE {#proxmox}

Run one of these in the shell of the Proxmox host.

=== "Debian container"

    Installs CannonCommander in a Debian container, without Docker. It needs the least memory and disk, and Proxmox backs it up with the container.

    ```sh
    bash -c "$(curl -fsSL https://raw.githubusercontent.com/junkerderprovinz/proxmox-apps/main/ct/cannoncommander.sh)"
    ```

    To update, run `update` in the container's console.

=== "From the image"

    Proxmox 9.1 and newer turn the container image into a container of its own (a technology preview in Proxmox). The data stays in folders under `/srv/cannoncommander` on the host.

    ```sh
    bash <(curl -fsSL https://raw.githubusercontent.com/junkerderprovinz/proxmox-apps/main/image.sh) install cannoncommander
    ```

    To update, run the same line with `update` in place of `install`. It keeps the folders and the address.

=== "Docker"

    Create a Docker container with the Community Scripts, then start compose.yaml in it as above:

    ```sh
    bash -c "$(curl -fsSL https://raw.githubusercontent.com/community-scripts/ProxmoxVE/main/ct/docker.sh)"
    ```

    For a virtual machine, take `vm/docker-vm.sh` from the same place.

Set a password before others can reach CannonCommander: [First start](first-start.md).
