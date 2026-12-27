# Papierkorb und Rückgängig

Gelöschte Dateien kommen erst in einen Papierkorb auf demselben Share, ein falsches ++f8++ kostet also nichts.

## Löschen {#delete}

1. Markier die Dateien.
2. Drück ++f8++ oder ++del++.
3. Klick auf **In den Papierkorb**.

**Endgültig löschen** im selben Dialog geht am Papierkorb vorbei und verlangt vorher einen zweiten Klick. ++shift+del++ öffnet den Dialog gleich mit endgültigem Löschen vorne. Ist **Papierkorb verwenden** aus, bietet der Dialog nur **Endgültig löschen** an.

![Der Dialog zum Löschen von setup-notes.md: die Datei kommt in den Papierkorb und lässt sich 30 Tage lang wiederherstellen, mit den Knöpfen Endgültig löschen und In den Papierkorb.](../assets/screenshots/delete.png)

Der Dialog listet auch die Container und VMs auf, die nutzen, was du löschst, siehe [Wer einen Ordner nutzt](jobs.md#used-by).

## Eine Datei zurückholen {#restore}

1. Wähl **Gehe zu > Papierkorb** oder klick in der Seitenleiste auf **Papierkorb**.
2. Such die Datei. Die Liste zeigt, woher sie kam, wer sie gelöscht hat und wann.
3. Klick auf **Wiederherstellen**. Sie kommt an ihren alten Platz zurück.

![Der Papierkorb: drei gelöschte Einträge mit Herkunft, Größe, Datum und wer sie gelöscht hat, dazu, wann der nächste endgültig weg ist.](../assets/screenshots/trash.png)

Markier mehrere und nimm **Auswahl wiederherstellen** oder **Papierkorb leeren**, um den Platz freizugeben.

## Einstellungen {#keep}

Unter **Einstellungen > Allgemein > Löschen**:

- **Vor dem Löschen fragen** zeigt, was weggeht, bevor es gelöscht wird. Ist es aus, löscht ++f8++ sofort.
- **Papierkorb verwenden** schickt gelöschte Dateien in den Papierkorb. Ist es aus, sind sie sofort weg.
- **Aufbewahren** entfernt alles nach 7, 14, 30 oder 90 Tagen endgültig aus dem Papierkorb. Vorgegeben sind 30.

![Einstellungen, Allgemein: der Startordner, Löschen mit Papierkorb und wie lange er aufbewahrt, dazu die Aufgaben.](../assets/screenshots/settings-general.png)

Die Desktop-App nimmt stattdessen den Papierkorb des Systems. Auf einem Laufwerk ohne Papierkorb, etwa einem Netzlaufwerk, fragt sie, ob sie endgültig löschen soll.

## Rückgängig {#undo}

++ctrl+z++ macht das letzte Umbenennen, den neuen Ordner oder die neue Datei, das Kopieren, Verschieben, Verknüpfen oder Löschen in den Papierkorb rückgängig. **Bearbeiten > Letzte Aktionen** listet die letzten zehn, so kannst du auch eine ältere wählen.
