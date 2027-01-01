# Kopieren und verschieben

Kopieren, Verschieben und Löschen laufen als Aufgaben auf dem Server. Du arbeitest weiter, und eine Aufgabe läuft auch dann weiter, wenn du die Seite schließt.

## Dateien ins andere Fenster kopieren {#copy}

1. Öffne den Zielordner in einem Fenster und die Dateien im anderen.
2. Markiere die Dateien. Siehe [Dateien markieren](panels.md#marking).
3. Drück ++f5++ zum Kopieren oder ++f6++ zum Verschieben.
4. Der Dialog fragt, ob du kopieren oder verschieben willst, und zeigt, was wohin geht. Unter **Nach** kannst du das Ziel noch ändern. Dann klick auf **Kopieren** oder **Verschieben**.

![Der Dialog zum Kopieren: ein Film und eine Zip-Datei von downloads nach backups.](../assets/screenshots/copy.png)

**Danach prüfen** liest die Kopie noch einmal und vergleicht die Prüfsummen. Besitzer, Rechte und Änderungszeit kommen immer mit.

Auf derselben Platte oder im selben Pool ist auch ein großer Film sofort kopiert. Beide Kopien teilen sich die Daten und brauchen erst mehr Platz, wenn du eine davon änderst. Das klappt mit Btrfs, APFS (Mac), den meisten XFS-Platten und mit ZFS-Pools, die Block Cloning können. Überall sonst wird die Kopie ganz geschrieben.

Du kannst Dateien auch von einem Fenster ins andere ziehen oder ++ctrl+c++, ++ctrl+x++ und **Bearbeiten > Einfügen** nehmen. Beim Ziehen kopiert ++ctrl++, ++shift++ verschiebt und ++alt++ legt eine symbolische Verknüpfung an (auf dem Mac: Option, Command oder beide). Ein kleines Schild am Mauszeiger zeigt, was beim Loslassen passiert. Ohne Taste kopiert das Ziehen.

Für einen zweiten Namen derselben Datei, der keinen Platz belegt, nimm **Hart verlinken** aus dem [Kontextmenü](context-menu.md#shift). Das klappt auf derselben Platte oder im selben Pool.

## Wenn ein Name schon vergeben ist {#conflicts}

Gibt es einen Namen im Ziel schon, zeigt ein Dialog beide Fassungen nebeneinander und markiert, welche neuer oder größer ist. Klick auf **Ersetzen**, **Überspringen** oder **Beide behalten**, einen Namen nach dem anderen. Mit **Für alle übernehmen** beantwortest du alle übrigen Namen auf einmal, dazu kommt **Nur Neuere ersetzen** als vierte Wahl. Beim Verschieben steht **Ersetzen** vorn, beim Kopieren **Beide behalten**.

![Der Konfliktdialog für Steuer 2025.xlsx: die neue Datei, größer und neuer, neben der, die schon in backups/dokumente liegt, mit Ersetzen, Überspringen und Beide behalten.](../assets/screenshots/conflict.png)

## Wer einen Ordner nutzt {#used-by}

Kommt CannonCommander an Docker oder libvirt heran, wie unter Unraid, listen die Dialoge zum Verschieben, Umbenennen und Löschen die Container und VMs auf, die nutzen, was du markiert hast, jeweils mit dem Pfad, den sie sehen. Nutzt einer davon den ganzen Ordner, wirst du gefragt, bevor etwas passiert. Das gilt auch beim Einfügen, beim Loslassen nach dem Ziehen und beim Umbenennen direkt in der Zeile.

![Der Dialog zum Verschieben für den Ordner isos: der Container netbootxyz sieht ihn als /assets, die VM Ubuntu nutzt ihre ISO-Datei darin.](../assets/screenshots/move-in-use.png)

## Während eine Aufgabe läuft {#running}

Nach deiner Bestätigung bleibt der Dialog offen und zeigt die Aufgabe: den erledigten Anteil, das Tempo und die Dateien, die gerade unterwegs sind. **Mehr Details** zeigt zusätzlich einen Verlauf des Tempos und die Restzeit. Lief alles gut, schließt sich der Dialog von selbst. Hak **Fenster nach Abschluss offen lassen** an, wenn du erst das Ergebnis lesen willst, oder schick ihn mit **Im Hintergrund** weg. Nach einem Fehler bleibt er mit **Wiederholen** offen, und nach einem fertigen Kopieren oder Verschieben bietet er **Ziel öffnen** an.

## Die Aufgaben im Blick {#jobs}

**Werkzeuge > Aufgaben** oder ++alt+4++ zeigt alles, was läuft.

![Das Fenster Aufgaben: ein fertig kopiertes ISO-Abbild in backups, dazu die Wahl zwischen nacheinander und gleichzeitig.](../assets/screenshots/jobs.png)

Bei jeder Aufgabe kannst du:

- sie anhalten und weiterlaufen lassen,
- ihr Tempo begrenzen,
- sie abbrechen oder nach einem Fehler wiederholen,
- die Reihenfolge ändern, per Ziehen, mit den Pfeilen oder mit ++alt+arrow-up++ und ++alt+arrow-down++.

**Mehrere Aufgaben** legt fest, ob sie **Nacheinander** laufen, was die Platten schont, oder **Gleichzeitig**. Unter **Einstellungen > Allgemein** setzt du außerdem ein Tempo für alle Aufgaben zusammen und eine Meldung im Browser oder in Unraid, wenn eine lange Aufgabe fertig ist.

![Einstellungen, Allgemein: Startordner, Löschen und die Aufgaben mit Tempolimit, Paritätsprüfung und Benachrichtigungen.](../assets/screenshots/settings-general.png)

Nach einem Neustart des Containers laufen die Aufgaben weiter. Startest du eine abgebrochene Kopie mit denselben Dateien und demselben Ziel neu, macht sie dort weiter, wo sie aufgehört hat.

## Unraids eigene Prüfungen {#unraid}

Bevor eine Kopie startet, prüft CannonCommander, was Unraid tun würde:

- **Paritätsprüfung läuft**: Ist **Während der Paritätsprüfung warten** an (Einstellungen > Allgemein, so voreingestellt), warten Kopien ab 2 GB, bis die Prüfung fertig ist. Bei kleineren wählst du **Jetzt** oder **Danach**.
- **Zu wenig Platz**: Hat keine Platte des Shares mehr Platz über ihrem Mindestfreiraum, sagt CannonCommander das, bevor die Kopie mittendrin stehen bleibt, und bietet eine Platte an, auf der Platz ist.
- **Disk-Share und User-Share**: Eine Kopie zwischen `/mnt/disk1/x` und `/mnt/user/x` würde die Datei auf 0 Byte kürzen. CannonCommander verhindert das und bietet einen sicheren Weg an.
- **Harte Links**: Die Kopie einer hart verlinkten Datei belegt den Platz noch einmal, und ein Verschieben über Shares oder Pools hinweg trennt den Link. Der Dialog sagt das und bietet einen harten Link an, wo einer geht.

## Rückgängig {#undo}

++ctrl+z++ nimmt das letzte Kopieren oder Verschieben zurück. Siehe [Papierkorb und Rückgängig](trash.md#undo).
