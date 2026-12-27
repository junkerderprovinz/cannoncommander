# Archive und Prüfsummen

## Dateien verpacken {#pack}

1. Markier die Dateien und Ordner.
2. Drück ++alt+p++ oder wähl **Datei > Verpacken**.
3. Gib dem Archiv einen **Namen**. Es landet im **Ordner** darunter, vorgegeben ist der Ordner des anderen Fensters.
4. **Erweitert** öffnet den Rest:
    - **Format**: **zip** öffnet sich auf jedem System ohne zusätzliches Programm, **tar.zst** ist am schnellsten und behält Rechte und Besitzer, **7z** packt am kleinsten, und **rar** braucht das Programm rar auf dem Server.
    - **Kompression**: Fotos, Videos und Musik werden kaum kleiner, für sie spart **Ohne** Zeit.
    - **Passwort**: zip, 7z und rar verschlüsseln mit AES-256.
5. Klick auf **Verpacken**. Das läuft als Aufgabe.

![Der Dialog Verpacken: zwei Objekte, der Name des Archivs und der Zielordner.](../assets/screenshots/pack.png)

## In ein Archiv hineinsehen {#browse}

Doppelklick auf ein Archiv oder drück darauf ++enter++. Es öffnet sich wie ein Ordner, nur zum Lesen. Einzelne Dateien kopierst du mit ++f5++ heraus.

![Fotos-Urlaub-2026.zip wie ein Ordner im linken Fenster geöffnet, mit dem Hinweis „im Archiv, nur lesen“.](../assets/screenshots/archive.png)

## Entpacken {#unpack}

1. Markier ein oder mehrere Archive oder Dateien in einem geöffneten Archiv.
2. Drück ++alt+u++ oder wähl **Datei > Entpacken**.
3. Prüf den **Ordner**. **In eigenen Ordner** hält die Dateien jedes Archivs getrennt.
4. Wähl, was passiert, **Wenn es das schon gibt**: Überspringen, Beide behalten oder Ersetzen. Ein verschlüsseltes Archiv fragt nach seinem Passwort.
5. Klick auf **Entpacken**.

ZIP, 7z, RAR, TAR und seine komprimierten Varianten lassen sich alle entpacken.

## Ein Archiv testen {#test}

**Datei > Archiv testen** liest jede Datei im Archiv, ohne es zu entpacken. Beschädigte Archive bleiben in der Liste rot markiert.

## Prüfsummen {#checksums}

1. Markier die Dateien und wähl **Datei > Prüfsummen erstellen**.
2. Wähl das **Verfahren**. SHA-256 steht bei den meisten Downloads dabei, BLAKE3 ist am schnellsten.
3. Kopier eine einzelne Prüfsumme oder speichere alle als `.sha256`-Datei neben den Dateien.

![Der Dialog Prüfsummen erstellen: SHA-256 für drei ISO-Dateien gewählt, mit einem Feld, um sie als .sha256-Datei zu speichern.](../assets/screenshots/checksums.png)

**Datei > Prüfsummen prüfen** vergleicht Dateien mit so einer Liste, aus einer Datei oder eingefügt.

## Teilen und zusammenfügen {#split}

**Datei > Datei aufteilen** zerlegt eine große Datei in Teile einer Größe deiner Wahl. **Datei > Zusammenfügen** setzt die Teile wieder zusammen.
