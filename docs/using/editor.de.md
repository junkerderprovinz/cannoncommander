# Editor

Ein Text- und Code-Editor im Browser, für die Compose-Datei oder eine Konfiguration, die du sonst über SSH öffnen würdest.

## Eine Datei bearbeiten {#edit}

1. Setz den Cursor auf eine Datei oder markier mehrere.
2. Drück ++f4++. Jede Datei öffnet sich in einem Tab.
3. Ändere sie und drück ++ctrl+s++.

![Der Editor mit einer Compose-Datei und einer Go-Datei in Tabs, Syntaxfarben, Zeilennummern und Statusleiste.](../assets/screenshots/editor.png)

++shift+f4++ legt eine neue Datei an und öffnet sie. In der Desktop-App kann **Editor für F4** unter **Einstellungen > Allgemein** Textdateien stattdessen an ein anderes Programm geben. Der eingebaute Editor sitzt dann im Kontextmenü der Datei.

## Praktische Tasten {#keys}

| Taste | Macht |
|---|---|
| ++ctrl+s++ | Speichern |
| ++ctrl+f++ und ++ctrl+h++ | Suchen, Suchen und ersetzen |
| ++f3++ und ++shift+f3++ | Nächster und vorheriger Treffer |
| ++ctrl+g++ | Zu einer Zeile springen |
| ++ctrl+d++ | Zeile duplizieren |
| ++alt+arrow-up++ und ++alt+arrow-down++ | Zeile verschieben |
| ++ctrl+slash++ | Zeile aus- oder einkommentieren |
| ++ctrl+tab++ und ++ctrl+w++ | Nächster Tab, Tab schließen |

Suchen und ersetzen kann auf Groß- und Kleinschreibung achten, nur ganze Wörter finden oder einen regulären Ausdruck nehmen. **Weitere Befehle** hat den Rest, etwa Zeilen sortieren, Schreibung ändern und Einklappen.

## Die Statusleiste {#status}

Ganz unten: Zeile und Spalte, die Einrückung, die Zeilenenden, die Kodierung und die Sprache. Klick auf einen Eintrag, um ihn zu ändern. Bei der Kodierung kannst du die Datei in einer anderen neu einlesen oder sie beim Speichern umwandeln. **Zeilen umbrechen** bricht lange Zeilen am Fensterrand um.

## Vim-Tasten {#vim}

**Einstellungen > Tastenkürzel > Vim-Tasten im Editor** stellt den Editor auf die Modi und Tasten von vim um.

## Wenn jemand anderes die Datei geändert hat {#conflict}

Hat sich die Datei auf dem Server geändert, während du sie bearbeitet hast, überschreibt CannonCommander sie nicht. Deine Fassung bleibt im Editor. Kopier also, was du brauchst, und lade die Datei neu, bevor du speicherst.

Brauchst du für eine Datei Administratorrechte, etwa für die Datei `hosts` von Windows, fragt die Desktop-App beim Speichern danach. Besitzer und Rechte der Datei bleiben dabei, wie sie waren.
