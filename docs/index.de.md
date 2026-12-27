---
hero:
  claim: Dateien markieren.
  accent: F5 drücken.
  text: Ein Dateimanager mit zwei Fenstern für deinen Server, im Browser, und für deinen Schreibtisch als App für Windows, macOS und Linux. Kopien laufen als Aufgaben, Gelöschtes landet erst im Papierkorb, und den Rest erledigt die Tastatur.
  buttons:
    - { text: Loslegen, link: getting-started/, primary: true }
    - { text: Bedienung, link: using/panels/ }
    - { text: Quellcode, link: "https://github.com/junkerderprovinz/cannoncommander" }
---

# CannonCommander

![Zwei Fenster im Browser: links die Freigabe downloads mit zwei weiteren Tabs, rechts die Freigabe backups, in der Seitenleiste Verknüpfungen, Fernziele und der Ordnerbaum.](assets/screenshots/panels-dark.png#only-dark)
![Zwei Fenster im Browser: links die Freigabe downloads mit zwei weiteren Tabs, rechts die Freigabe backups, in der Seitenleiste Verknüpfungen, Fernziele und der Ordnerbaum.](assets/screenshots/panels-light.png#only-light)

CannonCommander ist ein Dateimanager mit zwei Fenstern. Er läuft als Container auf deinem Server und öffnet sich im Browser, und er läuft als App für Windows, macOS und Linux auf deinem eigenen Rechner. Auf Unraid weiß er, welche Dateien auf dem Cache liegen, welche Platten schlafen und wie Unraid seine Rechte haben will.

Die Ordner und Dateien auf diesen Bildern sind ausgedacht.

## Zwei Fenster und die Tastatur {#two-panels}

Jedes Fenster zeigt einen Ordner, mit Tabs, wenn du mehr brauchst. Markier Dateien auf einer Seite, drück ++f5++, und sie werden auf die andere kopiert. ++f6++ verschiebt, ++f7++ legt einen Ordner an, ++f8++ löscht. ++ctrl+k++ findet jeden Befehl über seinen Namen.

[Fenster und Tabs](using/panels.md) · [Tastenkürzel](using/keys.md) · [Kontextmenü](using/context-menu.md)

## Kopien laufen als Aufgaben {#jobs}

![Das Kopierfenster für einen Film und eine ZIP-Datei, die von downloads nach backups gehen.](assets/screenshots/copy.png)

Kopieren, Verschieben und Löschen werden zu einer Aufgabe auf dem Server. Du arbeitest weiter, während sie läuft, siehst ihr Tempo, hältst sie an oder bremst sie und kannst den Browser schließen, ohne sie zu stoppen. Gelöschte Dateien landen erst im Papierkorb.

[Kopieren und Verschieben](using/jobs.md) · [Papierkorb und Rückgängig](using/trash.md)

## Jede Cloud wie ein Ordner {#remotes}

![Das Fenster zum Hinzufügen eines Fernziels, mit einem Raster aus Anbietern.](assets/screenshots/remote-add.png)

SFTP, SMB, WebDAV, S3 und die großen Cloud-Speicher werden über rclone eingehängt und erscheinen im Ordnerbaum neben deinen Shares.

[Fernziele](remote-storage.md)

## Genauer hinsehen mit der Leertaste {#quick-look}

![Ein Urlaubsfoto groß über den Fenstern, daneben Größe, Datum und Rechte.](assets/screenshots/quicklook.png)

++space++ zeigt die Datei unter dem Cursor groß und mit ihren Details, und mit den Pfeiltasten gehst du durch den Ordner. Bilder, Videos, Musik, PDFs, Office- und Adobe-Dateien, Mails, Schriften, Webseiten, Text und Code öffnen sich alle so.

[Schnellansicht und Vorschau](using/quick-look.md)

## Wo du anfängst {#start}

- Neu hier? [Installier ihn](getting-started/index.md) auf Unraid, einem anderen NAS, einem beliebigen Docker-Host oder deinem Rechner.
- Läuft er schon? Lern die [Fenster](using/panels.md) und die [Tasten](using/keys.md) kennen und such dir dann in der Seitenleiste aus, was du brauchst.
- Stimmt etwas nicht? Unter [Fehlersuche](troubleshooting.md) stehen die üblichen Ursachen.
