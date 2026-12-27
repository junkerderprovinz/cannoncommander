# Schnellansicht und Vorschau

## Schnellansicht mit der Leertaste {#quick-look}

Setz den Cursor auf eine Datei und drück ++space++. Mit den Pfeiltasten oder einem Klick gehst du durch den Ordner, ++i++ legt die Details der Datei darüber, ++enter++ öffnet sie, und ++esc++ oder ++space++ schließt die Schnellansicht.

Die Schnellansicht passt sich der Form der Datei an, bis zu neun Zehnteln des Bildschirms. PDFs, Office-Dokumente und Folien zeigen alle Seiten, Texte und Tabellen lassen sich scrollen. Verschieb sie oder ändere ihre Größe, dann öffnet sie sich beim nächsten Mal dort. Ein Doppelklick auf ihre Titelleiste stellt Größe und Platz wieder wie am Anfang her.

![Ein Urlaubsfoto bei Nacht groß über den Fenstern, daneben Größe, Abmessungen, Datum, Besitzer und Rechte.](../assets/screenshots/quicklook.png)

### In einem eigenen Fenster {#window}

In der Desktop-App unter Windows und Linux öffnet sich die Schnellansicht in einem eigenen Fenster, das du auf einen zweiten Bildschirm legen kannst.

- **Anheften** hält dieses Fenster offen, und die nächste Datei öffnet sich in einem neuen Fenster daneben. Ein angeheftetes Fenster schließt du mit seinem X.
- **Immer im Vordergrund** hält die Fenster der Schnellansicht über allen anderen.
- ++ctrl++ und das Mausrad zoomen ein Bild, eine Seite oder einen Text, und ein gezoomtes Bild verschiebst du durch Ziehen. Der Knopf mit der Zoomstufe zeigt wieder die ganze Datei.
- Gibt es nichts mehr zu scrollen, springt das Mausrad zur nächsten oder vorigen Datei.

## Der Vorschaubereich {#pane}

**Ansicht > Vorschaubereich** zeigt die Datei unter dem Cursor neben den Fenstern, bei einem Foto mit Kamera, Datum und Ort.

![Links downloads, rechts Urlaubsfotos, und der Vorschaubereich zeigt das gewählte Bild mit seinen Kameradaten.](../assets/screenshots/preview-pane.png)

## Vorschau im anderen Fenster {#other-panel}

++ctrl+q++ macht das andere Fenster zu einer Vorschau, die dem Cursor folgt. Noch einmal ++ctrl+q++ holt den Ordner zurück.

## Der Betrachter {#viewer}

++f3++ öffnet die Datei im Betrachter.

![Der Betrachter mit einem Urlaubsfoto, seiner Größe und seinem Datum und einem Streifen mit den anderen Bildern im Ordner.](../assets/screenshots/viewer.png)

Er zeigt:

- Bilder, auch TIFF und Kamera-Rohdateien, und mit den Pfeiltasten gehst du durch den Ordner,
- Video und Audio, bei einem Lied mit der echten Wellenform,
- PDF und Adobe-Dateien: Illustrator, EPS, PostScript, Photoshop, InDesign und XD,
- Office-Dateien: Word, Excel und PowerPoint ab 97, OpenDocument und RTF,
- gespeicherte Mails (`.eml` und `.msg`) mit Absender, Empfängern, Anhängen und Text, ohne Bilder aus dem Netz zu laden,
- Markdown, umschaltbar zwischen **Gerendert** und **Quelltext**, dazu Text und Code,
- E-Books, 3D-Modelle, Schriften, Disk-Images und Archive.

Ist **Videos im Browser abspielen** unter **Einstellungen > Dateiliste** an, wandelt ffmpeg Videos, die der Browser nicht abspielen kann, etwa MKV oder alte AVI-Dateien, beim Abspielen um. Mit einem [Office-Server](../integrations/office.md) öffnen sich Office-Dateien zum Bearbeiten. Eine Datei ohne Vorschau zeigt in der Schnellansicht und im Vorschaubereich ihr Symbol und ihre Details, im Betrachter ihre ersten Bytes.

Eine Schrift zeigt ihren Namen, das Alphabet, die Ziffern und einen Beispielsatz von 12 bis 72 Pixel. Tipp etwas in das Feld über den Größen, dann siehst du deinen Text in jeder Schrift des Ordners. Ein Klick auf den Pfeil daneben holt den Beispielsatz zurück.

Ändert sich eine Datei auf der Platte, lädt die Vorschau sie von selbst neu.

## Weblinks und HTML-Dateien {#web}

Ein Link als `.url`, `.webloc` oder `.desktop` zeigt Titel, Bild und Beschreibung seiner Seite, und ein Video auf der Seite läuft im Player der Website. Ein Klick auf die Adresse öffnet die Seite in deinem Browser. Seite und Bild holt der Server, nur der Player kommt von der Website selbst.

Willst du eine Seite behalten, zieh ihre Adresse oder einen Link aus dem Browser auf einen Ordner. Dort landet sie als `.url`-Verknüpfung mit dem Namen der Seite.

Eine HTML-Datei zeigt sich als fertige Seite, ohne Skripte und ohne Bilder oder Stile von anderen Servern.
