# Unraid

Die Unraid-Vorlage richtet alles für einen normalen Server ein. Die Vorgaben passen, die Installation dauert also eine Minute.

## Installieren {#install}

1. Öffne in Unraid den Tab **Apps**. Das ist der Store [Community Applications](https://ca.unraid.net/apps?q=cannoncommander).
2. Such nach **CannonCommander** und klick auf **Install**.
3. Lass die Felder, wie sie sind, und klick auf **Apply**.
4. Sobald der Container läuft, klick im Tab **Docker** auf sein Symbol und wähl **WebUI**, oder öffne `http://<dein Server>:8480`.

Du landest in den zwei Fenstern, auf beiden Seiten deine User-Shares:

![Die zwei Fenster nach der Installation: links downloads, rechts backups.](../assets/screenshots/panels-dark.png#only-dark)
![Die zwei Fenster nach der Installation: links downloads, rechts backups.](../assets/screenshots/panels-light.png#only-light)

## Was die Vorlage einbindet {#mappings}

| Feld | Im Container | Wozu |
|---|---|---|
| WebUI Port | `80`, angezeigt als `8480` | Die Oberfläche |
| Config | `/config` | Einstellungen, Datenbank, Vorschaubilder, die Konfiguration von rclone |
| Storage | `/mnt`, Zugriffsmodus **RW/Slave** | Deine Shares, Platten und Pools. Mit Slave erscheinen auch Platten, die später eingehängt werden |
| FUSE | `/dev/fuse` | Zum Einhängen von [Fernzielen](../remote-storage.md) |
| Unraid state | `/var/local/emhttp`, nur lesend | Platten, Pools und Shares, wie Unraid sie sieht |
| Unraid settings | `/boot/config`, nur lesend | Share-Einstellungen, damit Dateien richtig landen und die Rechte stimmen |

Die Variablen `PUID`, `PGID` und `UMASK` erklärt [Rechte](../configuration/permissions.md).

Die erweiterte Ansicht hat weitere Felder, aus oder leer, bis du sie brauchst: **Docker socket**, **Docker templates** und **Compose stacks** für die [Abstellkammer](../configuration/unraid.md#storeroom) und die [Office-Server](../integrations/office.md#connect), dazu **Unraid write access**, **emhttpd socket** und **Unraid notifications** für [ruhende Platten und Benachrichtigungen](../configuration/unraid.md#write).

!!! tip "Nächster Schritt"
    Solange kein Passwort gesetzt ist, darf jeder, der Port 8480 erreicht, in CannonCommander alles. Setz eins, bevor andere ihn erreichen: [Erster Start](first-start.md).
