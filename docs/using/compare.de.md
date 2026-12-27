# Vergleichen und synchronisieren

## Zwei Ordner vergleichen {#compare}

1. Öffne in jedem Fenster einen Ordner und drück ++ctrl+shift+c++ oder wähl **Werkzeuge > Ordner vergleichen**.
2. Der Dialog zählt, was gleich ist, was auf einer Seite neuer ist und was es nur auf einer Seite gibt.

![Der Dialog Ordner vergleichen: 4 Einträge gleich, links 1 neuerer und 3 nur hier, rechts 2 neuere und 1 nur hier.](../assets/screenshots/compare.png)

3. **Unterschiede markieren** markiert in beiden Fenstern jede Datei, die sich unterscheidet, mit einem Abzeichen, das den Grund nennt.

![Beide Fenster mit markierten Unterschieden und Abzeichen wie nur hier, älter und neuer.](../assets/screenshots/compare-marked.png)

Sind die Unterschiede markiert, kopiert ++f5++ sie hinüber.

**Ansicht > Synchron navigieren** hält beide Fenster im Gleichschritt: Öffnest du auf einer Seite einen Unterordner, zieht die andere mit.

## Synchronisieren {#sync}

1. Klick im Vergleichsdialog auf **Synchronisieren** oder wähl **Werkzeuge > Synchronisieren**.
2. Wähl die **Richtung**: nach links, beide oder nach rechts.
3. Wähl unter **Vergleichen nach**, wie verglichen wird: Größe und Datum geht schnell, Inhalt liest jede Datei und findet auch, was Größe und Datum übersehen.
4. Schalte **Unterordner einbeziehen** ein, wenn du sie dabeihaben willst.
5. **Spiegeln** löscht im Ziel zusätzlich, was es in der Quelle nicht gibt. Gelöschtes landet im Papierkorb.
6. Prüf die Schritte in der Vorschau und schalte ab, was du nicht willst.
7. Klick auf **Synchronisieren**. Das läuft als Aufgabe.

![Der Dialog Synchronisieren: Richtung, Vergleichen nach, Unterordner, Spiegeln und eine Vorschau der Schritte mit Kopieren und Ersetzen.](../assets/screenshots/sync.png)

**In ArrowLoop planen** übergibt das Ordnerpaar an [ArrowLoop](https://github.com/junkerderprovinz/arrowloop) als regelmäßige Sync-Aufgabe. Trag vorher unter **Einstellungen > Anbindungen > ArrowLoop** dessen Adresse und Token ein.

## Zwei Dateien vergleichen {#diff}

Markier in jedem Fenster eine Datei und wähl **Werkzeuge > Dateien vergleichen**. Textdateien erscheinen nebeneinander, die Änderungen sind hervorgehoben.

## Doppelte Dateien {#duplicates}

1. Öffne den Ordner und wähl **Werkzeuge > Doppelte Dateien**.
2. Leg fest, was **Gleich heißt**: Name und Größe oder nur Größe. Nur Größe findet auch umbenannte Kopien.
3. Wähl **Neueste behalten**, **Älteste behalten** oder hak die Kopien selbst an.
4. **Kopien löschen** löscht sie. Ist **Papierkorb verwenden** an, landen sie im Papierkorb. Eine Kopie bleibt immer.

![Der Dialog Doppelte Dateien: eine Gruppe, ein Foto, das es in 2026 und in Urlaub gibt, mit der Wahl, welches bleibt.](../assets/screenshots/duplicates.png)

## Speicherbelegung {#disk-usage}

++alt+d++ zeigt, was unterhalb des aktuellen Ordners Platz belegt: als Baum, als Kacheln, nach Dateityp oder als Liste der größten Dateien. Die Kacheln sind danach eingefärbt, welche Art Datei ein Ordner am meisten enthält, oder nach Alter. **Hier öffnen** zeigt den Ordner im Fenster, **Löschen** entfernt, was du ausgewählt hast.

Unter Unraid zeigt **Laufwerke** jede Platte und jeden Pool mit Füllstand, Temperatur, letztem Paritätscheck oder Scrub und dem Tag, an dem sie voraussichtlich voll ist. Admins bekommen außerdem die [Abstellkammer](../configuration/unraid.md#storeroom) für alles, was nichts auf dem Server mehr nutzt.

![Speicherbelegung der Shares als Kacheln: backups mit 107 GB ist am größten, danach system, isos, downloads, filme und serien.](../assets/screenshots/disk-usage.png)

## Aufräumen {#cleanup}

**Werkzeuge > Aufräumen** findet unterhalb eines Ordners leere Ordner und unordentliche Namen und bringt sie in einem Rutsch in Ordnung. Gelöschtes landet im Papierkorb.
