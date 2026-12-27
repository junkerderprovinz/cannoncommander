# Mehrfach umbenennen

Benenn eine ganze Reihe Dateien mit einem Muster um und sieh jeden neuen Namen, bevor sich etwas ändert.

## Eine einzelne Datei {#one}

++f2++ macht den Namen direkt in der Zeile zum Eingabefeld, bei einer Datei ist der Name bis zur Endung ausgewählt. ++enter++ oder ein Klick daneben übernimmt den neuen Namen, ++esc++ behält den alten. Ist ein Name vergeben oder nicht erlaubt, steht der Grund unter dem Feld. Sind mehrere Dateien markiert, öffnet ++f2++ **Mehrfach umbenennen**.

## Viele Dateien mit einem Muster {#pattern}

1. Markier die Dateien.
2. Drück ++ctrl+m++ oder wähl **Bearbeiten > Mehrfach umbenennen**.
3. Gib unter **Name** ein Muster ein, etwa `Urlaub-[C3]`. Rechts erscheinen die neuen Namen schon beim Tippen.
4. Klick auf **Umbenennen**. ++ctrl+z++ macht es rückgängig.

Kommt CannonCommander an Docker oder libvirt heran, listet der Dialog die Container und VMs auf, die die markierten Dateien nutzen, siehe [Wer einen Ordner nutzt](jobs.md#used-by).

![Der Dialog Mehrfach umbenennen: das Muster Urlaub-[C3] im Feld Name, darunter die Bausteine und die Vorschau mit alten und neuen Namen.](../assets/screenshots/rename.png)

## Bausteine {#tokens}

| Baustein | Wird zu |
|---|---|
| `[N]` | Der alte Name ohne Endung |
| `[E]` | Die alte Endung ohne Punkt |
| `[C]` | Ein Zähler. `[C3]` füllt auf drei Stellen auf: 001, 002 |
| `[D]` | Datum der letzten Änderung, als 2026-11-02 |
| `[P]` | Name des Ordners, in dem die Datei liegt |
| `[A]` | Aufnahmedatum des Fotos |
| `[K]` | Kameramodell |
| `[I]` und `[T]` | Interpret und Titel einer Musikdatei |
| `[R]` | Auflösung, etwa 1920x1080 |
| `[S2]` und `[F2]` | Staffel und Folge aus einem Namen wie S01E02 |

Klick im Dialog auf einen Baustein, dann kommt er ins Muster. **Endung** hat ein eigenes Muster, und unter **Zähler** stellst du ein, wo die Zählung beginnt und in welchen Schritten sie läuft.

## Beispiele {#examples}

| Muster | Vorher | Nachher |
|---|---|---|
| `Urlaub-[C3]` | `DSC_0001.jpg` | `Urlaub-001.jpg` |
| `[A] [K]` | `IMG_0203.jpg` | `2026-06-06 Pixel 9.jpg` |
| `[I] - [T]` | `track01.flac` | `Kevin MacLeod - Monkeys Spinning Monkeys.flac` |
| `Pioneer One S[S2]E[F2]` | `pioneer.one.s01e03.mkv` | `Pioneer One S01E03.mkv` |

## Suchen und ersetzen {#replace}

Unter dem Muster ändern **Suchen** und **Ersetzen durch** einen Teil jedes Namens. Mit **Regulärer Ausdruck** stehen `$1` und `$2` im Ersatz für die Gruppen. **Schreibung** setzt Namen ganz in Klein- oder Großbuchstaben oder schreibt jedes Wort groß.

## Vorlagen {#presets}

Die Liste **Vorlage** hat fertige Muster für Fotos nach Datum, für Interpret und Titel, für Serien und für die Auflösung. **Muster als Vorlage speichern** hebt dein eigenes auf, und es folgt deinem Konto auf jedes Gerät.

## Im Editor {#editor}

**Im Editor** öffnet die Namen als Textzeilen. Ändere sie mit Suchen und Ersetzen oder von Hand, speichere, und die Dateien werden umbenannt.
