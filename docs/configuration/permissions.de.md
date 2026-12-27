# Rechte

## Wem neue Dateien gehören {#variables}

| Variable | Vorgabe | Was sie tut |
|---|---|---|
| `PUID` | `99` | Der Benutzer, als der der Server läuft und neue Dateien schreibt. 99 ist Unraids `nobody`. `0` lässt ihn als root laufen |
| `PGID` | `100` | Die Gruppe für neue Dateien, Unraids `users` |
| `UMASK` | `000` | Die Rechtemaske für neue Dateien. 000 passt zu Unraids Shares, so kannst du über SMB weiter ändern, was CannonCommander schreibt |
| `TZ` | | Deine Zeitzone, etwa `Europe/Berlin` |

Auf anderen Servern setzt du `PUID` und `PGID` auf den Benutzer, dem deine Dateien gehören. `id` auf dem Server zeigt dir die Werte.

## Die Capabilities, die er behält {#capabilities}

Der Server läuft als `nobody` und behält ein paar Capabilities von root, jede nur, wenn der Container sie hat. Docker und die Unraid-Vorlage geben sie ihm:

- Mit `CHOWN` und `FOWNER` kann **Rechte wie Unraid setzen** Dateien an `nobody:users` übergeben.
- `DAC_READ_SEARCH` liest Dateien, die nur root lesen darf, etwa die Share-Einstellungen in `/boot/config`.
- `DAC_OVERRIDE` schreibt dort, wo nur root schreiben darf, etwa in Unraids Benachrichtigungsordner und in die Ordner auf dem Stick, aus denen die [Abstellkammer](unraid.md#storeroom) wegräumt.
- `NET_BIND_SERVICE` öffnet Port 80 dort, wo Ports unter 1024 root gehören, etwa in einem LXC auf Proxmox.

Was jede Person sieht und ändert, entscheiden trotzdem die [Benutzer](../access/users.md) und [Regeln](../access/rules.md) des Dateimanagers selbst.

## Rechte einer Datei ansehen und ändern {#properties}

1. Setz den Cursor auf die Datei oder den Ordner.
2. Drück ++alt+enter++ oder wähl **Datei > Eigenschaften und Rechte**.
3. Ändere den Besitzer, die Gruppe oder die Rechte. **Auch für alles darin** wendet sie auf einen ganzen Ordner an.
4. Klick auf **Speichern**.

![Eigenschaften und Rechte von setup-notes.md: Art, Ort, Größe und Daten, Besitzer nobody und Gruppe users, wo die Datei liegt, harte Links und die Rechte als Kästchen.](../assets/screenshots/properties.png)

Der Dialog zeigt auch, ob die Datei auf dem Cache oder im Array liegt, und ihre anderen Namen, wenn sie ein harter Link ist.

## Rechte wie Unraid setzen {#unraid}

Dateien, die ein Container als root geschrieben hat, können deine SMB-Benutzer aussperren. **Werkzeuge > Rechte wie Unraid setzen**, oder derselbe Eintrag im Kontextmenü nach einem Rechtsklick mit ++shift++, gibt die markierten Dateien an `nobody:users`, mit den Rechten, die Unraid für seine Shares nutzt. Das läuft als Aufgabe.

![Das Menü Werkzeuge: Suchen, Ordner vergleichen und abgleichen, doppelte Dateien, Aufräumen, Speicherbelegung, Ordner bündeln, Rechte wie Unraid setzen, Aufgaben, Fernziele und Platten schlafen legen.](../assets/screenshots/menu-tools.png)
