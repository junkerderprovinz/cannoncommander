# Terminal

Admins können eine Shell auf dem Server öffnen, direkt im Ordner, den sie gerade ansehen. Sie bleibt aus, bis du sie einschaltest.

## Einschalten {#on}

1. Öffne **Einstellungen > System**.
2. Schalte in der Karte **Terminal** das **Terminal im Browser** ein.

![Die Karte Terminal mit eingeschaltetem Terminal im Browser.](../assets/screenshots/terminal-switch.png)

!!! warning "Erst nachdenken, dann einschalten"
    Wer das Terminal öffnet, kann auf dem Server alles tun, was der Benutzer von CannonCommander darf, an jeder Zugriffsregel vorbei. Ist die Anmeldung aus, zählt jeder als Admin, der die Seite erreicht, und alle bekämen eine Shell.

## Ein Terminal öffnen {#open}

Jeder dieser Wege öffnet eines im aktuellen Ordner:

- tipp `bash`, `sh`, `cmd`, `terminal`, `powershell`, `pwsh` oder `wt` ins Pfadfeld (++ctrl+l++) und drück ++enter++. Liegt im Ordner ein Ordner mit diesem Namen, öffnet das Feld stattdessen den Ordner.
- **Werkzeuge > Terminal hier öffnen**,
- **Terminal hier öffnen** im Kontextmenü der Liste. Dort steht es nach einem Rechtsklick mit gedrückter ++shift++.

Solange der Schalter aus ist, sagt CannonCommander das und bietet dir den Weg zu den Einstellungen an.

## Was dort läuft {#what}

- Eine Linux-Shell im Container, `bash`, wo das Image sie hat.
- Sie läuft als `PUID:PGID`, ohne die zusätzlichen Capabilities, die der Server behält.
- Nur angemeldete Admins bekommen eine, nie ein API-Token, und jeder höchstens vier gleichzeitig.
- Sie schließt sich nach 30 Minuten ohne Eingabe, wenn die Sitzung endet und wenn der Schalter ausgeht.
- Öffnen und Schließen landen im Aktivitätsprotokoll. Was getippt wird, nicht.

## In der Desktop-App {#desktop}

Dieselben Wörter öffnen das Terminal deines eigenen Rechners in einem eigenen Fenster, ganz ohne Schalter. Das Flatpak kommt nicht an das Terminal des Rechners heran.

| System | Wort | Öffnet |
|---|---|---|
| Windows | `cmd` | Eingabeaufforderung |
| Windows | `powershell` | Windows PowerShell |
| Windows | `pwsh` | PowerShell 7 |
| Windows | `wt` | Windows Terminal |
| Windows | `bash`, `sh` | Die bash von Git for Windows oder WSL, falls installiert, sonst wie `terminal` |
| Windows | `terminal` | Windows Terminal, falls installiert, sonst die Eingabeaufforderung |
| macOS | jedes davon | Terminal |
| Linux | jedes davon | Das Terminal aus `TERMINAL` oder `x-terminal-emulator`, sonst das erste gängige, das sich findet |
