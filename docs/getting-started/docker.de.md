# Andere Docker-Hosts

Jeder Linux-Server mit Docker führt denselben Container aus wie die Unraid-Vorlage.

## Mit Docker Compose {#compose}

1. Leg einen Ordner dafür an und lade [compose.yaml](https://raw.githubusercontent.com/junkerderprovinz/cannoncommander/main/compose.yaml) hinein.
2. Setz `PUID` und `PGID` auf den Benutzer, dem deine Dateien gehören. `id` auf dem Server zeigt sie dir.
3. Starte ihn:

    ```sh
    docker compose up -d
    ```

4. Öffne `http://<dein Server>:8480`.

## Mit docker run {#run}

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

## Wo deine Dateien auftauchen {#folders}

CannonCommander zeigt die Ordner unter `/mnt/user`, so wie Unraid seine Shares anlegt. Auf einem anderen Server bindest du deine Ordner entweder dort ein, etwa mit `-v /srv/data:/mnt/user`, oder du fügst sie unter **Einstellungen > Quellen** hinzu.

![Einstellungen, Quellen: die Shares, der Cache, ein USB-Stick und die Fernziele, jeweils mit ihrem Index.](../assets/screenshots/sources.png)

Mehr dazu unter [Ordner](../configuration/folders.md).

!!! note "Ohne FUSE"
    Ohne `--device /dev/fuse` und `SYS_ADMIN` funktioniert alles außer dem Einhängen von Fernzielen. Auf Debian und Ubuntu blockiert das AppArmor-Profil von Docker FUSE-Mounts, dafür ist `apparmor:unconfined` da.

!!! note "Der Docker-Socket"
    Füg `-v /var/run/docker.sock:/var/run/docker.sock` hinzu oder nimm in compose.yaml die Raute vor dieser Zeile weg, dann findet CannonCommander ungenutzte Docker-Reste für die [Abstellkammer](../configuration/unraid.md#storeroom) und die [Office-Server](../integrations/office.md#connect), die daneben laufen. Der Socket steuert jeden Container, bind ihn also nur ein, wenn du allen mit Admin-Konto vertraust.

## Synology, QNAP und UGREEN {#nas}

=== "Synology"

    Öffne im Container Manager (DSM 7.2 oder neuer) **Project** und klick auf **Create**. Wähl einen Ordner für CannonCommander und lade compose.yaml hoch. Der Container Manager legt fehlende Ordner nicht an, leg also vorher in der File Station den Ordner `appdata` in diesem Ordner an.

=== "QNAP"

    Öffne in der Container Station **Applications** und klick auf **Create**. Füg compose.yaml ein und lass `./appdata` auf eine Freigabe zeigen, zum Beispiel `/share/Container/cannoncommander`.

=== "UGREEN"

    Öffne in der Docker-App von UGOS Pro **Project** und klick auf **Create**. Wähl einen Ordner für CannonCommander und füg compose.yaml ein.

Bevor du ihn startest, änderst du zwei Dinge in der Datei:

- Tausch `"/mnt:/mnt"` gegen den Ordner, in dem deine Freigaben liegen: `"/volume1:/mnt/user"` auf einer Synology oder einem UGREEN, `"/share/CACHEDEV1_DATA:/mnt/user"` auf einer QNAP. Eine Zeile pro Freigabe geht auch, etwa `"/volume1/media:/mnt/user/media"`.
- Setz `PUID` und `PGID` auf die IDs deines eigenen Benutzers. `id` über SSH zeigt sie dir. Der erste Benutzer auf einer Synology ist meist 1026 in der Gruppe 100. Mit der 1000 aus der Datei gehören neue Dateien einem anderen Benutzer, und du kannst sie über SMB nicht ändern.

Wenn dein NAS `/dev/fuse`, `SYS_ADMIN` oder `apparmor:unconfined` ablehnt, lösch diese Zeilen. Dann gehen nur die Fernziele nicht.

## Proxmox VE {#proxmox}

Führ einen dieser Befehle in der Shell des Proxmox-Hosts aus.

=== "Debian-Container"

    Installiert CannonCommander in einem Debian-Container, ohne Docker. Das braucht am wenigsten Speicher und Platz, und Proxmox sichert ihn mit dem Container.

    ```sh
    bash -c "$(curl -fsSL https://raw.githubusercontent.com/junkerderprovinz/proxmox-apps/main/ct/cannoncommander.sh)"
    ```

    Zum Aktualisieren führst du `update` in der Konsole des Containers aus.

=== "Aus dem Image"

    Proxmox 9.1 und neuer machen aus dem Container-Image einen eigenen Container (in Proxmox eine Technologievorschau). Die Daten bleiben in Ordnern unter `/srv/cannoncommander` auf dem Host.

    ```sh
    bash <(curl -fsSL https://raw.githubusercontent.com/junkerderprovinz/proxmox-apps/main/image.sh) install cannoncommander
    ```

    Zum Aktualisieren führst du dieselbe Zeile mit `update` statt `install` aus. Die Ordner und die Adresse bleiben erhalten.

=== "Docker"

    Leg mit den Community Scripts einen Docker-Container an und starte darin compose.yaml wie oben:

    ```sh
    bash -c "$(curl -fsSL https://raw.githubusercontent.com/community-scripts/ProxmoxVE/main/ct/docker.sh)"
    ```

    Für eine virtuelle Maschine nimmst du `vm/docker-vm.sh` von derselben Stelle.

Setz ein Passwort, bevor andere CannonCommander erreichen: [Erster Start](first-start.md).
