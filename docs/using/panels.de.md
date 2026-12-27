# Fenster und Tabs

![Zwei Fenster: links downloads mit zwei weiteren Tabs, rechts backups, dazu die Seitenleiste mit Verknüpfungen, Fernzielen und dem Ordnerbaum.](../assets/screenshots/panels-dark.png#only-dark)
![Zwei Fenster: links downloads mit zwei weiteren Tabs, rechts backups, dazu die Seitenleiste mit Verknüpfungen, Fernzielen und dem Ordnerbaum.](../assets/screenshots/panels-light.png#only-light)

## Die Teile der Oberfläche {#parts}

- **Seitenleiste** links: Verknüpfungen, Fernziele und der Ordnerbaum. ++ctrl+b++ blendet sie aus.
- **Zwei Fenster**, jedes mit einem Ordner. Im aktiven Fenster leuchtet die Zeile mit dem Cursor in deiner Akzentfarbe.
- **Menüleiste** oben: Datei, Bearbeiten, Ansicht, Gehe zu, Werkzeuge und Hilfe. ++f10++ öffnet sie über die Tastatur.
- **Statuszeile** unter jedem Fenster: wie viele Objekte, was markiert ist, freier Platz und unter Unraid, wo neue Dateien landen.

Neben dem Pfad jedes Fensters sitzen **Zurück**, **Eine Ebene hoch** und **Aktualisieren**.

## Unterwegs im Dateibaum {#moving}

| Das willst du | Taste |
|---|---|
| Zwischen den Fenstern wechseln | ++tab++ |
| Eine Ebene hoch | ++backspace++ oder ++alt+arrow-up++ |
| Zurück und vor | ++alt+arrow-left++ und ++alt+arrow-right++ oder die Seitentasten der Maus |
| Zu einer Datei springen | Die ersten Buchstaben ihres Namens tippen |
| Einen Pfad eingeben | ++ctrl+l++ |
| Ordnerverlauf | ++alt+arrow-down++ |
| Ein Fenster oder zwei Fenster | ++ctrl+1++ und ++ctrl+2++ |
| Fenster tauschen | ++ctrl+u++ |
| Diesen Ordner im anderen Fenster öffnen | ++ctrl+period++ |
| Ordner neu einlesen | ++ctrl+r++ |

Tipp `bash`, `cmd` oder `terminal` ins Pfadfeld und drück ++enter++, dann öffnet sich dort ein [Terminal](../integrations/terminal.md).

## Tabs {#tabs}

| Das willst du | So geht's |
|---|---|
| Neuer Tab mit dem aktuellen Ordner | ++ctrl+t++, das **+** hinter den Tabs oder ein Doppelklick auf die leere Tableiste |
| Tabs wechseln | ++ctrl+tab++ und ++ctrl+shift+tab++ |
| Tab schließen | ++ctrl+w++ oder ein Klick mit der mittleren Maustaste |

Mit einem Rechtsklick auf einen Tab kannst du ihn duplizieren, an seinen Ordner binden oder alle anderen schließen.

## Deine letzte Sitzung {#session}

Nach einem Neustart oder einer neuen Anmeldung öffnen beide Fenster wieder mit ihren Tabs und Ordnern, und das zuletzt aktive Fenster ist wieder aktiv. Gibt es einen Ordner nicht mehr, öffnet sich der nächste Ordner darüber. Schalte **Einstellungen > Allgemein > Letzte Sitzung wiederherstellen** aus, wenn das linke Fenster stattdessen im **Startordner** beginnen soll.

## Die Seitenleiste {#sidebar}

- **Verknüpfung anlegen**: Zieh Ordner auf die Karte **Verknüpfungen** oder klick auf das **+** neben ihrer Überschrift, dann kommt der aktuelle Ordner dazu.
- **Umsortieren**: Zieh eine Verknüpfung nach oben oder unten oder nimm ihr Rechtsklickmenü. Dort kannst du sie auch umbenennen.
- **Entfernen**: Klick auf die Nadel, die erscheint, wenn du auf eine Verknüpfung zeigst, oder wähl **Aus der Seitenleiste lösen**. Das klappt auch bei Home, Downloads, dem Papierkorb und den anderen festen Zeilen. Über das **+** holst du sie aus der Liste **Ausgeblendet** zurück.

In der Desktop-App gibst du einem Laufwerk mit ++f2++ oder **Laufwerk umbenennen** in seinem Menü einen Namen wie „Daten (D:)“. Der Pfad bleibt gleich, Verknüpfungen und Tabs funktionieren also weiter.

## Die Menüleiste {#menus}

Jeder Befehl steht in einem Menü, die Taste gleich daneben.

![Das Menü Ansicht ist offen: ein oder zwei Fenster, Seitenleiste, Vorschau, versteckte Dateien, Darstellung, Gruppieren, Sortieren und Fenster-Profile.](../assets/screenshots/menu-view.png)

## Einen Befehl finden {#palette}

++ctrl+k++ öffnet die Befehlssuche. Tipp ein paar Buchstaben und drück ++enter++. Sie findet auch die Ordner, die du oft öffnest.

![Die Befehlssuche mit dem eingetippten Wort vergleich, darunter Dateien vergleichen und Ordner vergleichen.](../assets/screenshots/palette.png)

## Dateien markieren {#marking}

| Das willst du | So geht's |
|---|---|
| Zeile markieren und eine weiter | ++insert++ |
| Einzelne Dateien dazunehmen | ++ctrl++ und ein Klick |
| Einen Bereich markieren | ++shift++ und ein Klick |
| Nach Muster markieren, etwa `*.jpg` | ++plus++ |
| Auswahl umkehren | ++asterisk++ |
| Markierung aufheben | ++minus++ oder ++esc++ |
| Alles markieren | ++ctrl+a++ |

Ein Rechtsklick öffnet das [Kontextmenü](context-menu.md). Mit ++shift++ und Rechtsklick kommen die selteneren Befehle dazu.

## Unraid im Blick {#unraid}

Unter Unraid tragen Dateien, die noch auf dem Cache liegen, die Marke **Cache**, und die Statuszeile nennt, wo neue Dateien landen, etwa **Cache → Array**. Eine schlafende Platte zeigt ihre Ordner aus dem Index und schläft weiter, bis eine Datei darauf gebraucht wird. Ein Hinweis sagt dir, wann sie anläuft.

## Fenster-Profile {#profiles}

**Ansicht > Fenster-Profile** speichert beide Fenster mit ihren Tabs und Listenspalten unter einem Namen. So lädst du dieselbe Anordnung später wieder.
