# Ansichten und Spalten

Jeder Ordner behält seine eigene Ansicht und seine eigenen Spalten.

## Eine Ansicht wählen {#layout}

Wähl **Ansicht > Darstellung** und eine der neun Ansichten, schalte mit ++ctrl+shift+v++ der Reihe nach durch oder nimm den Ansichtsknopf neben der Suche eines Fensters.

![Das Menü Ansicht mit dem Untermenü Darstellung: Details, Kompakt, Liste, Inhalt, Spalten, Kacheln, Große Kacheln, Galerie und Laufwerke.](../assets/screenshots/menu-layout.png)

| Ansicht | Gut für |
|---|---|
| Details | Alles auf einen Blick, mit den Spalten deiner Wahl |
| Kompakt und Liste | Viele Dateien auf wenig Platz |
| Inhalt | Dateien mit einer Zeile darüber, was drinsteht |
| Spalten | Tiefe Ordnerbäume, eine Spalte pro Ebene |
| Kacheln und Große Kacheln | Fotos und Videos mit Vorschaubildern, jeder Name vollständig |
| Galerie | Quadratische Bilder ohne Namen, dicht gepackt |
| Laufwerke | Platten und Pools mit ihrem Füllstand |

In der Ansicht Liste ist eine Spalte so breit wie ihr längster Name, und das Mausrad scrollt seitwärts.

++ctrl++ und das Mausrad über der Liste zoomen von kompakten Zeilen über immer größere Kacheln bis zur Galerie.

Große Kacheln in einem breiten Fenster (++ctrl+1++):

![Ein Ordner mit Fotos aus 2026 als große Kacheln in einem breiten Fenster.](../assets/screenshots/gallery-dark.png#only-dark)
![Ein Ordner mit Fotos aus 2026 als große Kacheln in einem breiten Fenster.](../assets/screenshots/gallery-light.png#only-light)

## Spalten wählen {#columns}

Die Ansicht Details kennt 144 Spalten: neben Name, Größe und Datum etwa Unraids Platte und Share, Rechte, Videocodec, Länge und Regie, Interpret, Album, BPM und Bewertung, Kamera, Objektiv und Weißabgleich, die Stichwörter und die Bearbeitungszeit eines Dokuments, Absender und Empfänger gespeicherter Mails, den Produktnamen eines Programms, Prüfsummen und mehr.

1. Wähl **Ansicht > Spalten wählen**.
2. Hak die gewünschten Spalten an und klick auf **Übernehmen**.
3. Zieh einen Spaltenkopf, um die Spalte zu verschieben, oder seinen rechten Rand, um die Breite zu ändern. Ein Doppelklick auf den Rand passt die Spalte an ihren Inhalt an. Auch die Namensspalte lässt sich verschieben, in einem Musikordner kann die Titelnummer also vor ihr stehen.

![Der Dialog Spalten mit einem Suchfeld und den Spaltengruppen nebeneinander, vorne Allgemein, Musik und Dokumente.](../assets/screenshots/columns.png)

Ein Rechtsklick auf den Spaltenkopf blendet einzelne Spalten nach Gruppen ein oder aus.

### Spalten für jeden Ordner {#folder-columns}

Spalten gehören zu dem Ordner, in dem du sie änderst, und seine Unterordner erben sie, bis einer eigene bekommt. Sonst zeigt ein Ordner die Standardspalten.

Der Dialog Spalten und das Rechtsklickmenü des Spaltenkopfs bieten außerdem:

- **Für diesen Ordner und Unterordner übernehmen** gibt jedem Ordner darunter dieselben Spalten, auch denen, die eigene hatten.
- **Für alle Ordner übernehmen** macht die Spalten dieses Ordners zum Standard für alle Ordner und verwirft die Spalten, die andere Ordner behalten hatten.
- **Spalten dieses Ordners zurücksetzen** gibt dem Ordner wieder die Spalten des Ordners darüber.

**Standard wiederherstellen** holt in jedem Ordner die Spalten Name, Größe und Datum zurück.

## Gruppieren, sortieren und flache Ansicht {#group}

- **Ansicht > Gruppieren** ordnet die Dateien in Gruppen nach Art, Datum oder Größe.
- **Ansicht > Sortieren** sortiert nach Name, Größe, Datum oder Typ, genau wie ein Klick auf einen Spaltenkopf.
- **Ansicht > Flache Ansicht** (++ctrl+shift+b++) zeigt die Dateien aller Unterordner in einer Liste.
- **Ansicht > Nur auf dem Cache** zeigt nur, was noch auf Unraids Cache wartet.

## Vorschaubilder {#thumbnails}

ffmpeg erstellt im Hintergrund Vorschaubilder für Fotos und Videos. Auf einem langsamen Server schaltest du sie unter **Einstellungen > Dateiliste > Videos und Bilder** aus.
