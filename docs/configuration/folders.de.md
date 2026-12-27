# Ordner

## Was der Container einbindet {#mappings}

| Pfad im Container | Was drin liegt |
|---|---|
| `/config` | `config.yaml`, die Datenbank mit Benutzern, Einstellungen, Aufgaben und dem Index, der Vorschaubild-Cache und die Konfiguration von rclone |
| `/mnt` | Deine Shares, Platten und Pools, unter denselben Pfaden wie auf dem Server |
| `/var/local/emhttp` | Nur lesend. Unraids aktuelle Sicht auf Platten, Pools und Shares |
| `/boot/config` | Nur lesend. Die Einstellungen jedes Shares, gelesen für die Ablage von Dateien und für die Unraid-Rechte |

Alle arbeiten in den Freigaben unter `/mnt/user`. Die Platten und Pools sind nur für Admins da. Ohne weiteres Zutun klappen die Anzeige, wo eine Datei liegt, die anderen Namen eines harten Links und das Bündeln eines Ordners auf einer Platte.

Auf Unraid ist der Zugriffsmodus von `/mnt` **RW/Slave**, damit auch später eingehängte Platten und Pools auftauchen.

## Quellen {#sources}

Eine Quelle ist ein Ordner, den CannonCommander oben im Ordnerbaum zeigt, mit einem Index für die schnelle Suche. **Einstellungen > Quellen** listet sie auf:

![Einstellungen, Quellen: die Shares unter /mnt/user mit 182.344 Dateien, der Cache, ein USB-Stick nur lesend und ohne Index sowie die Fernziele.](../assets/screenshots/sources.png)

### Eine Quelle hinzufügen {#add}

1. Klick auf **Quelle hinzufügen**.
2. Trag unter **Name** einen Namen ein, etwa Platte 3, und wähl den **Ordner**.
3. Leg mit **Für die Suche einlesen** fest, ob die Quelle in den Suchindex kommt, und trag unter **Nicht einlesen** Namen ein, die draußen bleiben, etwa `cache` oder `*.tmp`.
4. Schalte **Nur lesen** ein, wenn dort niemand etwas ändern soll, auch kein Admin.
5. Starte CannonCommander neu, wenn die Seite danach fragt.

Admins erreichen die Platten und Pools unter `/mnt`, ohne sie hinzuzufügen, und die Karte **Platten und Pools** listet sie auf. Füg eine hier hinzu, etwa `/mnt/disk3`, wenn sie einen festen Platz oben im Ordnerbaum bekommen soll.

### Auf anderen Servern {#other}

CannonCommander startet mit `/mnt/user`. Auf einem Server ohne diesen Ordner fügst du hier deine eigenen Ordner hinzu, etwa `/srv/data`, nachdem du sie in den Container eingebunden hast.

## Die Desktop-App {#desktop}

Unter Windows ist jedes Laufwerk eine Quelle, auf dem Mac dein Benutzerordner und `/Volumes`. Unter Linux ist die eine Quelle der ganze Rechner ab `/`, und nur dein Benutzerordner wird für die Suche eingelesen. **Einstellungen > Quellen** ändert diese Liste.
