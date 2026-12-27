# Sicherheit

CannonCommander kann alles lesen, ändern und löschen, was du in ihn einbindest. Er verdient also dieselbe Sorgfalt wie die Weboberfläche von Unraid.

## Die kurze Checkliste {#checklist}

1. [Setz ein Passwort](getting-started/first-start.md#password), bevor andere CannonCommander erreichen.
2. Schalte für Admins die [Zwei-Faktor-Authentifizierung](access/two-factor.md) ein.
3. Erreich ihn von außen nur über einen [Reverse Proxy](configuration/reverse-proxy.md) mit https oder über ein VPN.
4. Gib Leuten die [Rolle und den Bereich](access/users.md), die sie brauchen, und nicht mehr.
5. Lass das [Terminal](integrations/terminal.md) und den [Schreibzugriff auf Unraid](configuration/unraid.md#write) aus, solange du sie nicht brauchst.

## Wie er dich schützt {#how}

- **Anmeldung.** Ein Passwort ist freiwillig, aber ohne eins ist jeder Admin, der den Port erreicht. Sobald ein Konto ein Passwort hat, meldet sich jeder Besucher an. Nach falschen Passwörtern muss jeder Name länger warten, und eine Adresse wird für 15 Minuten gesperrt, siehe [Falsche Passwörter](access/sign-in.md#limit).
- **Der Datenordner ist gesperrt.** Die Datenbank und `config.yaml` in `/config` lassen sich nicht über den Dateimanager öffnen, auch nicht von einem Admin und auch nicht über eine eingebundene Freigabe, die `/config` enthält. Ein Fernziel, das dorthin führt, wird nicht eingehängt, und ein Link im Ordner eines Fernziels öffnet ihn auch nicht. Die Programme, die CannonCommander ausführt, kann man lesen, aber nicht ändern. Dasselbe gilt für Systemordner im Container wie `/usr`, die keine neue Quelle und kein Fernziel öffnen kann.
- **Fernziele können keine Programme starten.** rclone-Optionen, die einen Befehl auf dem Server ausführen, etwa `ssh` oder `bearer_token_command`, werden bei neuen und geänderten Fernzielen abgelehnt, und ein älteres Fernziel mit so einer Option ist mit **Startet ein Programm** markiert, siehe [Fernziele](remote-storage.md#programs). Ein Fernziel auf einem Ordner dieses Servers bekommt denselben Schutz wie der Ordner selbst.
- **Benutzer und Regeln.** Admins sehen alles. Alle anderen bleiben in ihrem eigenen Bereich, und [Zugriffsregeln](access/rules.md) verbergen einen Ordner oder machen ihn schreibgeschützt, in der Oberfläche, bei WebDAV, Freigabelinks und API-Tokens gleichermaßen. Disk-Shares sind nur für Admins.
- **API-Tokens** können nur lesend sein. Neue Tokens, Passkeys und Anmeldedienste verlangen eine frische Anmeldung oder noch einmal dein Passwort, siehe [Passwortabfrage bei Änderungen](access/sign-in.md#ask). Ein Admin kann die Sitzungen, Tokens und Passkeys aller Benutzer sehen und widerrufen und ein Konto sperren.
- **Der Schreibzugriff auf Unraid** ist aus, bis du ihn einschaltest, denn der emhttpd-Socket steuert das ganze Array.
- **Der Docker-Socket** ist nicht eingebunden, solange du ihn nicht einbindest, denn er steuert jeden Container. Mit ihm können Admins Ungenutztes in die [Abstellkammer](configuration/unraid.md#storeroom) räumen und [Office-Server](integrations/office.md#privacy) anbinden, die neben CannonCommander laufen, und die Fenster zum Verschieben, Umbenennen und Löschen nennen die Container, die einen Ordner nutzen. Das JWT-Secret eines Office-Servers wird erst kopiert, wenn ein Admin auf **Verbinden** klickt.
- **Das Terminal** ist aus, bis du es einschaltest, denn es gibt Admins eine Shell mit den Rechten des Benutzers von CannonCommander.
- **MCP-Schlüssel** lesen nur, bis du Schreiben erlaubst, und das fragt noch einmal nach deinem Passwort. Der Server hebt von jedem Schlüssel nur einen Fingerabdruck auf, und ein Admin kann das Schreiben wieder wegnehmen oder jeden Schlüssel widerrufen.

## Ein Sicherheitsproblem melden {#report}

Bitte meld es vertraulich über die [Security Advisories von GitHub](https://github.com/junkerderprovinz/cannoncommander/security/advisories/new) und nicht in einem öffentlichen Issue. Ich melde mich so bald wie möglich bei dir.
