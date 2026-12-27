# Fernziele

SFTP, SMB, WebDAV, S3, die großen Cloud-Speicher und alles andere, was rclone spricht, erscheinen als Ordner neben deinen Shares. rclone ist im Container schon dabei.

## Ein Fernziel hinzufügen {#add}

1. Öffne **Einstellungen > Fernziele** und wähl eine Kachel: **Cloud** (Nextcloud, Google Drive und viele mehr), **Objektspeicher** (S3, MinIO oder Garage) oder **Server** (SFTP, SMB oder WebDAV).

    ![Einstellungen, Fernziele: die Kacheln Cloud, Objektspeicher und Server, ein Google Drive und eine SMB-Freigabe, jeweils mit ihrem Einhängeordner, darunter die Einstellungen zum Einhängen.](assets/screenshots/remotes.png)

2. Wähl den Anbieter oder such nach ihm.

    ![Der Dialog zum Verbinden einer Cloud: ein Suchfeld und ein Raster von Anbietern, jeder mit seinem Logo.](assets/screenshots/remote-add.png)

3. Füll die Felder des Anbieters aus. Bei SFTP sind das der Server, der Benutzername und ein Passwort oder eine Schlüsseldatei.
4. Gib ihm einen **Namen** und prüf **Einhängen unter**. Der Pfad muss unterhalb von `/remotes` liegen.
5. Klick auf **Testen**, dann auf **Hinzufügen**.

![Das Formular für SFTP: Server 192.168.1.20, Benutzername backup, Port, Passwort, Schlüsseldatei, Ordner, dann der Name und der Einhängeordner.](assets/screenshots/remote-sftp.png)

Das Fernziel erscheint in der Seitenleiste unter **Fernziele**. Öffne es wie jeden Ordner und kopier mit ++f5++ zwischen ihm und deinen Shares:

![Ein Google Drive im linken Fenster und der Share dokumente im rechten, in der Seitenleiste ist gdrive unter Fernziele hervorgehoben.](assets/screenshots/remote-browse.png)

Schlägt rclone fehl, zeigt der Dialog den Fehler in einem roten Hinweis. Ein Fernziel, das sich nicht einhängen ließ, bekommt in der Liste das Abzeichen **Fehler**, und sein Tooltip nennt den Grund.

## Anbieter mit Anmeldung im Browser {#token}

Bei Google Drive, OneDrive, Dropbox und einigen anderen meldest du dich über eine Webseite an. Der Server kann keine öffnen, deshalb erzeugst du einmal auf deinem Rechner ein Token:

1. Installier [rclone](https://rclone.org/install/) auf einem Rechner mit Browser.
2. Klick im Formular des Fernziels auf **Bei … anmelden**, wo statt der Punkte dein Anbieter steht, und kopier dann den Befehl unter **Am PC ausführen**. Er sieht etwa so aus: `rclone authorize "drive"`.
3. Führ ihn in einem Terminal aus, melde dich im Browser an, der sich öffnet, und erlaub den Zugriff.
4. Das Terminal gibt ein Token aus. Füg es unter **Token** ein und klick auf **Übernehmen**.

CannonCommander bekommt nur das Token, nie dein Passwort.

## Einhängen und Zwischenspeicher {#cache}

Die Karte **Einhängen** auf derselben Seite:

- **Beim Start einhängen** hängt jedes Fernziel ein, sobald der Container startet.
- **Zwischenspeicher** hält Dateien eine Weile auf dem Server, damit Programme sie wie lokale Dateien öffnen können. **Aus** spart Platz, **Beim Schreiben** passt für die meisten Zwecke, **Voll** ist am schnellsten und braucht am meisten Platz.
- **Höchstens** begrenzt den Zwischenspeicher auf 10, 50 oder 200 GB.

## Optionen, die ein Programm starten {#programs}

Die rclone-Optionen `ssh`, `bearer_token_command` und `shared_credentials_file` lassen rclone einen Befehl auf dem Server ausführen. Deshalb lehnt CannonCommander sie bei neuen und geänderten Fernzielen ab. Ein Fernziel, das schon eine davon hat, ist mit **Startet ein Programm** gekennzeichnet. Hast du das nicht selbst eingerichtet, entfern es.

## Ein Fernziel auf einen Ordner dieses Servers {#local}

Ein Fernziel kann zu einem Ordner auf dem Server selbst führen, etwa über **Alias** oder **Verschlüsselt**. CannonCommander prüft jede Datei, nachdem rclone sie geschrieben hat, deshalb dauert das Kopieren in so ein Fernziel länger als in eine Cloud. Es kann kein eigenes `encoding` setzen, ein Zwischenspeicher darüber kann `tmp_upload_path` nicht nutzen, und rclone erstellt dafür keine öffentlichen Links. CannonCommanders eigene [Freigabelinks](using/shares.md) funktionieren aber. Ein Fernziel, das in den Datenordner von CannonCommander führt oder zu den Programmen, die es ausführt, wird nicht eingehängt, siehe [Sicherheit](security.md#how).

## Wo was liegt {#where}

- Die Konfiguration von rclone: `/config/rclone`.
- Die eingehängten Fernziele: unterhalb von `/remotes` im Container. Weder der Server noch andere Container sehen sie.

## Was der Container braucht {#needs}

Zum Einhängen braucht er `/dev/fuse` und die Capability `SYS_ADMIN`, die das Unraid-Template setzt. Unter Debian und Ubuntu muss außerdem das AppArmor-Profil von Docker es erlauben, siehe [Andere Docker-Hosts](getting-started/docker.md).

Die Desktop-App hat keine Fernziele. Häng sie stattdessen auf dem Server ein.
