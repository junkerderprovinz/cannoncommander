# Suchen

Es gibt zwei Arten zu suchen: das Suchfeld eines Fensters und einen Suchdialog mit allen Feldern.

## Im Ordner suchen {#filter}

1. Drück ++slash++ oder ++ctrl+f++ oder klick auf die Lupe neben dem Pfad.
2. Tipp einen Teil eines Namens oder ein Muster. Die Liste zeigt die Treffer schon beim Tippen, aus diesem Ordner und allen Unterordnern.
3. Der Ordnerknopf im Feld beschränkt die Suche auf diesen Ordner.
4. ++esc++ zeigt wieder den ganzen Ordner.

![Der Fotoordner 2026, gefiltert auf die Namen, die IMG_021 enthalten.](../assets/screenshots/quick-filter.png)

## Nach Feldern suchen {#fields}

Das Suchfeld versteht mehr als Namen. Klick in das leere Feld, dann zeigt sein Menü Beispiele:

| Eingabe | Findet |
|---|---|
| `*.mkv` | Jede MKV-Datei |
| `IMG_????.jpg` | IMG_ und vier Zeichen |
| `#Steuer` | Dateien mit dem Schlagwort Steuer |
| `width:>=3840 codec:hevc` | 4K-Videos in HEVC |
| `modified:<7d` | Dateien, die sich in der letzten Woche geändert haben |
| `rating:>=4` | Lieder und Fotos mit vier Sternen oder mehr |

Breite, Höhe, Codec, Interpret, Kamera, Größe, Änderungsdatum, Dauer und jeder Spaltenname funktionieren als Feld. Ein eingetipptes Datum folgt der Datumsreihenfolge deiner Region.

## Gespeicherte Suchen {#saved}

Der Speicherknopf im Feld legt die Suche im Menü des Feldes ab. Öffnest du sie später, sucht sie unterhalb des Ordners, den das Fenster gerade zeigt, mit den aktuellen Treffern. Öffnest du sie von einer anderen Seite aus oder in einem Archiv, springt sie zu dem Ordner, in dem du sie gespeichert hast.

## Der Suchdialog {#search}

1. Drück ++alt+f7++, ++f9++ oder ++ctrl+e++.
2. Füll aus, was du weißt:
    - **Name**: Muster wie `*.iso *.img` oder ein Teil des Namens. `*` steht für beliebig viele Zeichen, `?` für genau eines.
    - **Enthält Text**: ein Wort in Text- und Quelltextdateien.
    - **Suchen in**: der Ordner, in dem die Suche beginnt.
    - **Versteckte Dateien**, **Größe**, **Geändert** und **Art** grenzen sie weiter ein.
3. Drück ++enter++. Die Treffer erscheinen im Dialog.
4. **Als Tab öffnen** listet die Treffer in einem Fenster auf. Dort kopierst, verschiebst oder löschst du sie wie in jedem Ordner. **Suche speichern** legt sie für das Suchfeld ab.

![Der Suchdialog mit dem Muster *.iso im Feld Name, dem Ordner für die Suche, Größe, Datum und Art.](../assets/screenshots/search.png)

## Der Index {#index}

Suche und Ordnergrößen sind schnell, weil CannonCommander für jede Quelle einen Index führt. Belebte Ordner liest er öfter ein, ruhige seltener, mal alle 5 Minuten, mal nur alle 12 Stunden. So tauchen auch Dateien auf, die andere Container ändern.

**Einstellungen > Quellen** zeigt jede Quelle mit ihren Dateien und dem Zeitpunkt, an dem sie zuletzt eingelesen wurde. **Alle neu einlesen** startet einen frischen Durchlauf.

![Einstellungen, Quellen: die Shares mit 182.344 Dateien, der Cache, ein USB-Stick ohne Index und die Fernziele, darunter die Karte Index.](../assets/screenshots/sources.png)

Platten und Pools werden nie indiziert, eine schlafende Platte schläft also weiter.
