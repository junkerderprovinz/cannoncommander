# API-Tokens

Skripte, WebDAV-Clients und andere Programme melden sich mit einem API-Token statt mit deinem Passwort an. Ein Token lässt sich aufs Lesen beschränken, und es darf nie mehr als du selbst.

![Die Karte API-Tokens mit einem Token, backup-skript, das lesen und schreiben darf, und dem Knopf Token erstellen.](../assets/screenshots/account-tokens.png)

## Token erstellen {#create}

Tokens gehen auch, solange CannonCommander noch kein Passwort hat. Ein Token aus dieser Zeit steht für den Admin und endet, sobald CannonCommander eine Anmeldung verlangt, also nach dem ersten Passwort oder dem ersten Anmeldedienst. Seine Zeile sagt das auch.

1. Öffne **Einstellungen > Konto & Sicherheit** und scroll zu **API-Tokens**.
2. Klick auf **Token erstellen**.
3. Trag unter **Name** ein, wofür es da ist, etwa `backup-skript`.
4. Wähl die **Rechte**: Lesen oder Lesen und schreiben.
5. Wähl unter **Gültig für**, wie lange es gilt: 30 Tage, 90 Tage, 1 Jahr oder Immer.
6. Klick auf **Erstellen**. Ist deine Anmeldung älter als 10 Minuten, fragt CannonCommander erst nach deinem Passwort, siehe [Erneute Passwortabfrage](sign-in.md#ask).
7. Kopier das Token. Du siehst es nur dieses eine Mal.

![Das Fenster Token erstellen: ein Name, die Rechte Lesen oder Lesen und schreiben und die Gültigkeit 30 Tage, 90 Tage, 1 Jahr oder Immer.](../assets/screenshots/token-add.png)

## Ein Token benutzen {#use}

Schick es im Header `Authorization` mit:

```sh
curl -H "Authorization: Bearer <token>" https://files.example.com/api/v1/me
```

Die vollständige Beschreibung der API liegt unter `/api/v1/openapi.yaml`.

Für [WebDAV](../integrations/webdav.md) nimmst du das Token als Passwort.

## Was ein Token darf {#rights}

Ein Token handelt als du, mit deiner Rolle, deinem Bereich und deinen [Zugriffsregeln](rules.md). Ein Token zum Lesen kann ansehen und herunterladen, sonst nichts. Ein [Terminal](../integrations/terminal.md) bekommen Tokens nie.

## Ein Token widerrufen {#revoke}

Klick in der Zeile des Tokens auf **Widerrufen**. Programme, die es benutzen, werden sofort abgewiesen. Ein Admin sieht und widerruft die Tokens aller Benutzer unter **Einstellungen > Benutzer & Gruppen**: Benutzer öffnen und neben **Zugänge** auf **Ansehen** klicken.

Ein Zurücksetzen des Passworts über das Container-Log beendet jedes Token, siehe [Passwort vergessen](sign-in.md#reset).
