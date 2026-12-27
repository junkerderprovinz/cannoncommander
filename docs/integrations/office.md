# Office files

CannonCommander previews Word, Excel, PowerPoint and OpenDocument files on its own. With an office server of yours, they also open for editing in the browser, in the quick look and with ++f3++.

## Connect an office server {#connect}

1. Open **Settings > Integrations** and click **Pick an office server** in the **Office** card.
2. Click the tile of your server: OnlyOffice, Euro-Office or Collabora.
3. When that server runs as a container next to CannonCommander, the click connects it. CannonCommander takes the address and, for OnlyOffice and Euro-Office, the JWT secret from the container, tests the connection and saves it.
4. Otherwise enter its **Server address**, the one it answers at in the browser, and for OnlyOffice and Euro-Office the **JWT secret** from the office container's `JWT_SECRET`. Without the secret they turn every file away. Click **Connect**.

![The Office card with no office server connected and the button Pick an office server.](../assets/screenshots/office.png)

![The window Pick an office server with the tiles Collabora Online, Euro-Office and OnlyOffice.](../assets/screenshots/office-tiles.png)

The connected server shows as a row with **Test**, **Edit** and **Remove**. Open a document with ++f3++ and choose **Open in** with the name of your server.

Finding the container needs the Docker socket, `/var/run/docker.sock`, mounted into CannonCommander's container, as the Unraid template offers under **Docker socket**. CannonCommander only reads from it here. In the desktop app, in a Proxmox container or on umbrelOS there is no socket, so you enter the address.

### Which address it picks {#address}

A container can be reachable at several addresses. CannonCommander tries them in this order and keeps the first that answers:

- the WebUI address of the Unraid template, or a Traefik `Host()` rule,
- a published port on the host you opened CannonCommander at, such as `http://tower.lan:9900`,
- the container's own address on a LAN network such as `br0`,
- its address on a Docker network.

When CannonCommander is opened over https, an https address comes first, because the browser refuses an editor on plain http inside an https page. If the found address is not the one your browser uses, for example a reverse proxy, change **Server address** after connecting.

## Collabora {#collabora}

Collabora has no JWT secret. It decides by its `aliasgroup1` setting which servers may open documents in it, and without one it takes the first server that calls.

If Collabora already works for another app, such as Nextcloud, add CannonCommander's address to its settings, for example in the container's environment:

```
aliasgroup1=https://cloud.example.com:443
aliasgroup2=http://tower.lan:8480
```

When the container's setting names other servers only, connecting says so and names the address to add. Restart Collabora afterwards.

Collabora serves https with a certificate of its own by default, which CannonCommander and the browser do not trust. Behind a reverse proxy, start it with `extra_params=--o:ssl.enable=false --o:ssl.termination=true` and connect the proxy's https address.

## An OnlyOffice server without JWT_SECRET {#own-secret}

An OnlyOffice container started without `JWT_SECRET` makes up a secret of its own and keeps it inside the container, so connecting asks for it. Read it with

```
docker exec <container> /var/www/onlyoffice/documentserver/npm/json -f /etc/onlyoffice/documentserver/local.json 'services.CoAuthoring.secret.session.string'
```

and enter it under **JWT secret**. Setting `JWT_SECRET` on the container is simpler and survives an update.

## What CannonCommander reads {#privacy}

Finding the office servers reads the image name, the addresses and the ports of the running containers. It looks at the environment of office containers only, and the secret never leaves the server: the page only learns whether there is one. Only a click on the tile copies it into CannonCommander's settings, the same place a secret you type in goes.

## Videos and pictures {#media}

**Settings > File list** has the **Videos and pictures** card:

- **Thumbnails** for photos and videos, made by ffmpeg in the background.
- **Play videos in the browser** converts formats such as MKV while they play. It takes computing time, so it is off by default.

## ArrowLoop {#arrowloop}

[ArrowLoop](https://github.com/junkerderprovinz/arrowloop) plans recurring syncs. Click **Connect ArrowLoop** in its card and enter its address and an API token. Once connected, **Plan in ArrowLoop** in the [sync window](../using/compare.md#sync) hands it a folder pair. If ArrowLoop sees the shares under other paths, such as `/data` instead of `/mnt/user`, add the pair under **Paths**.

## Share providers {#providers}

**Settings > Integrations** also connects the providers a share link can go through, such as CastleParcel, Nextcloud or a cloud drive. See [Share through a provider](../using/shares.md#providers).
