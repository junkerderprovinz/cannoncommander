# Zugriffsregeln

Regeln verbergen einen Ordner im Bereich einer Person oder geben ihn nur zum Lesen frei, für einen Benutzer, eine Gruppe oder alle.

![Einstellungen, Zugriffsregeln: backups für Anna verborgen, filme für Gast nur zum Lesen und Dateien mit *.partial* für alle verborgen, darunter die Prüfung.](../assets/screenshots/rules.png)

## Regel anlegen {#add}

1. Öffne **Einstellungen > Zugriffsregeln** und klick auf **Regel anlegen**.
2. **Gilt für**: ein Benutzer, eine Gruppe oder alle.
3. **Pfad oder Muster**:
    - ein Pfad wie `/mnt/user/backups` gilt für den Ordner und alles darin,
    - ein Muster mit Stern wie `*.partial*` passt auf Namen überall,
    - ein Muster mit Schrägstrich wie `appdata/*/cache` wirkt wie ein Pfad.
4. **Regel**: Verbergen, Nur lesen oder Erlauben.
5. Klick auf **Anlegen**.

![Das Fenster Regel anlegen: gilt für alle, das Feld Pfad oder Muster und die Regeln Verbergen, Nur lesen und Erlauben.](../assets/screenshots/rule-add.png)

## Die Reihenfolge zählt {#order}

Die erste Regel, die passt, gewinnt. **Erlauben** hebt eine Regel weiter unten auf, etwa um einen Unterordner eines verborgenen Ordners zu öffnen:

| # | Gilt für | Pfad | Regel |
|---|---|---|---|
| 1 | Anna | `/mnt/user/backups/anna` | Erlauben |
| 2 | Anna | `/mnt/user/backups` | Verbergen |

Verschieben kannst du eine Regel mit **Nach oben** oder **Nach unten** unter **Weitere Aktionen** in ihrer Zeile.

## Eine Regel prüfen {#check}

Die Karte **Regel prüfen** sagt dir, was eine Person an einem Pfad sieht. Wähl die Person und den Ordner, und **Ergebnis** zeigt Sichtbar, Nur lesen oder Verborgen, dazu die Regel, die das entschieden hat.

## Wo die Regeln gelten {#where}

Überall: in der Oberfläche, bei [WebDAV](../integrations/webdav.md), bei Freigabelinks, [API-Tokens](tokens.md) und beim [MCP-Server](../integrations/mcp.md). Plattenfreigaben wie `/mnt/disk1` sind nur für Admins da.

Dateien, die ein Muster verbirgt, gehen mit, wenn ihr Ordner gelöscht oder verschoben wird. Beim Kopieren bleiben sie draußen.
