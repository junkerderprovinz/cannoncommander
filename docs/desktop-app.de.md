# Desktop-App

CannonCommander läuft auch als App unter Windows, macOS und Linux, mit derselben Oberfläche in einem eigenen Fenster, für die Dateien auf deinem Rechner.

## Installieren {#install}

=== "Windows"

    1. Lade den Installer für [x64](https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/cannoncommander-windows-amd64-installer.exe) oder [ARM](https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/cannoncommander-windows-arm64-installer.exe) herunter.
    2. Starte ihn. Die App ist nicht von Microsoft signiert, deshalb warnt Windows vielleicht: Klick auf **Weitere Informationen** und dann auf **Trotzdem ausführen**.

=== "macOS"

    1. Lade das [Universal-Zip](https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/cannoncommander-macos-universal.zip) herunter und entpack es.
    2. Schieb CannonCommander in **Programme**.
    3. Die App ist nicht von Apple signiert. Klick sie beim ersten Start mit der rechten Maustaste an und wähl **Öffnen**.

=== "Linux"

    - Der Installer für [x64](https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/cannoncommander-linux-amd64-installer) oder [ARM](https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/cannoncommander-linux-arm64-installer). Mach ihn ausführbar und starte ihn.
    - Das Flatpak aus dem [Flatpak-Repository](https://junkerderprovinz.github.io/flatpak/). Du fügst es einmal hinzu, und neue Versionen kommen wie bei deinen anderen Flatpaks über `flatpak update` oder dein Software-Center:

        ```sh
        flatpak remote-add --user --if-not-exists junkerderprovinz https://junkerderprovinz.github.io/flatpak/junkerderprovinz.flatpakrepo
        flatpak install junkerderprovinz io.github.junkerderprovinz.cannoncommander
        ```

        Für einen Rechner, der das Repository nicht hinzufügen soll, hängt an jedem Release auch die Flatpak-Datei für [x64](https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/cannoncommander-linux-amd64.flatpak) oder [ARM](https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/cannoncommander-linux-arm64.flatpak).
    - Das AppImage für [x64](https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/cannoncommander-linux-amd64.AppImage) oder [ARM](https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/cannoncommander-linux-arm64.AppImage). Es bringt GTK und WebKitGTK mit und läuft ab Ubuntu 22.04. Mach es ausführbar und starte es von überall. Seine Hilfsprogramme landen in einem Ordner `modules` daneben.
    - Ein Zip auf der [Release-Seite](https://github.com/junkerderprovinz/cannoncommander/releases/latest), das aus jedem Ordner läuft.

Die Installer, das Mac-Zip und die AppImages gibt es auch auf [itch.io](https://junkerderprovinz.itch.io/cannoncommander).

## Der erste Start {#first-start}

Ein Willkommensfenster fragt einmal nach einem Fenster oder zweien:

![Das Willkommensfenster beim ersten Start: das Logo von CannonCommander und zwei Karten, Ein Fenster und Zwei Fenster, jede mit einer kleinen Skizze ihrer Aufteilung.](assets/screenshots/desktop.png)

- **Ein Fenster**: ein Ordner über die ganze Breite, Ordnerbaum und Verknüpfungen daneben.
- **Zwei Fenster**: zwei Ordner nebeneinander.

Zu jeder Wahl gehören passende Tasten, die du unter **Einstellungen > Tastenkürzel** ändern kannst. **Hilfe > Willkommensfenster** zeigt die Auswahl noch einmal.

## Was anders ist als auf dem Server {#differences}

- Die Fenster öffnen sich in deinem Benutzerordner. Welche Laufwerke auftauchen, erklärt [Ordner](configuration/folders.md#desktop).
- Es gibt keine Anmeldung. Der Server der App lauscht nur auf 127.0.0.1 und antwortet nur seinem eigenen Fenster, deshalb fehlen in den Einstellungen Konto, Benutzer, Zugriffsregeln und Freigabelinks.
- Fernziele bleiben dem Server vorbehalten.
- Gelöscht wird in den Papierkorb deines Systems.
- Unter Windows und Linux öffnet sich die [Schnellansicht](using/quick-look.md) in einem eigenen Fenster, das du auf einen anderen Bildschirm schieben kannst.
- Wenn du `cmd`, `terminal` oder `powershell` ins Pfadfeld tippst, öffnet sich das Terminal deines Rechners, siehe [Terminal](integrations/terminal.md#desktop).
- Unter Windows und Linux öffnet **Als Standard-Dateimanager festlegen** unter **Einstellungen > Allgemein** Ordner aus anderen Programmen in CannonCommander.

## Updates {#updates}

Einmal am Tag sucht die App nach einem neuen Release und installiert es für den nächsten Start. Sie nimmt nur ein Release mit der Signatur von CannonCommander und prüft den Download gegen die signierten Prüfsummen. **Einstellungen > Info** bietet dann einen Neustart an. Ein AppImage ersetzt seine eigene Datei. Unter Windows aktualisiert eine geplante Aufgabe eine Kopie, die für alle Benutzer installiert ist, deshalb kommt keine Abfrage nach Administratorrechten.

**Automatisch aktualisieren** unter **Einstellungen > Info** schaltet das ab, und **Nach Updates suchen** daneben geht trotzdem. Das Flatpak aktualisiert sich über `flatpak update` oder dein Software-Center.

Sobald eine neue Version da ist, installiert sie **Jetzt aktualisieren** dort sofort, auch wenn **Automatisch aktualisieren** aus ist, und **Jetzt neu starten** startet sie. Die Kopie für alle Benutzer unter Windows überlässt auch das der geplanten Aufgabe.

## Hilfsprogramme {#helpers}

Die App bringt ffmpeg für Vorschaubilder und Videos mit, 7-Zip für 7z-Archive, MuPDF für PDF-Seiten und Ghostscript für EPS- und PostScript-Dateien. Das Flatpak hat sein eigenes Ghostscript eingebaut. Unter Windows und Linux lädt der Installer die Hilfsprogramme getrennt herunter, und jedes Update erneuert sie. Auf dem Mac stecken sie in der App. Fehlt eins, holt **Einstellungen > Info** es wieder.

Zum Packen von RAR-Archiven nimmt die App WinRAR, unter Linux `rar`, falls installiert. Die Windows-Version zeigt keine Vorschaubilder für PDF-Dateien.

## Wo sie ihre Daten ablegt {#data}

Die Konfiguration, die Datenbank, das Log `cannoncommander.log` und das Update-Log `update.log` liegen in einem Ordner `CannonCommander`:

| System | Ordner |
|---|---|
| Windows | `%APPDATA%\CannonCommander` |
| macOS | `~/Library/Application Support/CannonCommander` |
| Linux | `~/.config/CannonCommander` |
| Flatpak | `~/.var/app/io.github.junkerderprovinz.cannoncommander/config/CannonCommander` |

Die geplante Aufgabe unter Windows schreibt ihr Log nach `%ProgramData%\CannonCommander\update.log`. Setz die Umgebungsvariable `CC_DATA` auf einen anderen Ordner, dann legt die App alles dort ab und läuft neben der üblichen Kopie.
