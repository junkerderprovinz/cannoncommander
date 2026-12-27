# MCP-Server

Über den eingebauten MCP-Server können deine KI-Assistenten deine Dateien durchsuchen und lesen und mit deiner Erlaubnis auch aufräumen. Jeder Assistent bekommt einen eigenen Schlüssel mit genau den Rechten seines Besitzers.

## Einen Assistenten verbinden {#connect}

1. Öffne **Einstellungen > Anbindungen** und such die Karte **MCP-Server**.

    ![Die Karte MCP-Server: Status an mit 2 Schlüsseln, der Endpunkt http://nas.local:8480/mcp, der Knopf Client wählen und zwei Schlüssel mit ihren Aufrufen von heute.](../assets/screenshots/mcp.png)

2. Klick auf **Client wählen** und such deinen aus. **Anderer Client** passt für jeden, der nicht in der Liste steht.

    ![Die Liste der Clients, auf deinem Rechner und in der Cloud, jeder mit seinem Logo.](../assets/screenshots/mcp-clients.png)

3. Folg den drei Schritten im Fenster: einen Schlüssel anlegen, die Konfiguration in deinen Client kopieren und warten, bis das Fenster **Verbunden** meldet.

    ![Das Fenster Claude Code verbinden: ein neuer Schlüssel mit Namen und dem Schalter Schreiben, der Befehl, den du einmal in einem Terminal ausführst, und das Warten auf den ersten Aufruf.](../assets/screenshots/mcp-connect.png)

Der Endpunkt ist `/mcp` unter der Adresse von CannonCommander, etwa `http://nas.local:8480/mcp`. Er spricht Streamable HTTP und nimmt den Schlüssel im Header `Authorization` oder `X-API-Key` an.

## Lesen und schreiben {#rights}

- Ein neuer Schlüssel liest nur: Er listet Ordner, sucht und liest Textdateien.
- **Schreiben** ist ein Schalter je Schlüssel und fragt erst nach deinem Passwort, wenn CannonCommander eines hat. Ist er an, kann der Assistent Ordner anlegen, kopieren, verschieben, umbenennen, Dinge in den Papierkorb legen und wiederherstellen.
- Jede Änderung ist eine Aufgabe, die du verfolgen und rückgängig machen kannst. Endgültig gelöscht wird nichts.
- Schreiben ist auf 25 Einträge je Aufruf und 200 pro Stunde begrenzt.

Was der Assistent liest, etwa Ordnernamen oder den Text einer Datei, geht an seinen KI-Anbieter.

## Einen Schlüssel im Blick behalten {#log}

Jeder Schlüssel zeigt seine Aufrufe von heute und wann er zuletzt benutzt wurde. Sein Protokoll listet, was er im letzten Monat getan hat, und das [Aktivitätsprotokoll](../troubleshooting.md#activity) nennt bei jeder Änderung den Schlüssel. **Ersetzen** gibt einem Schlüssel ein neues Geheimnis, **Widerrufen** beendet ihn.

Ein Admin sieht die Schlüssel aller Konten und kann ihnen das Schreiben nehmen oder sie widerrufen. Der Server speichert von jedem Schlüssel nur einen Fingerabdruck.

## Assistenten in der Cloud {#oauth}

Web-Chats in der Cloud können keinen Schlüssel nutzen. Für sie gilt:

1. Mach CannonCommander über https aus dem Internet erreichbar, etwa hinter einem [Reverse Proxy](../configuration/reverse-proxy.md). Ein Login am Proxy darf die Oberfläche schützen, aber `/mcp`, `/oauth/` und `/.well-known/` müssen ohne ihn durchkommen.
2. Schalte als Admin in derselben Karte unter **Schlüssel aller Konten** die **Anmeldung über OAuth** ein, mit der öffentlichen Adresse.
3. Trag CannonCommander im Assistenten mit der **Connector-URL** aus der Karte ein. Der Assistent schickt dich auf eine Seite von CannonCommander, wo du ihn zulässt, nach der Anmeldung, falls es ein Passwort gibt.

## In der Desktop-App {#desktop}

Der Endpunkt ist `http://127.0.0.1:<port>/mcp`. Der Port kann sich ändern, wenn ein anderes Programm ihn belegt hat. Schau also in die Karte, wenn ein Client keine Verbindung mehr bekommt. Die Anmeldung über OAuth braucht eine öffentliche Adresse, deshalb gibt es sie in der Desktop-App nicht.
