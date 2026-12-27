# Anmelden

Solange kein Konto ein Passwort hat, ist jeder Admin, der CannonCommander erreicht. Sobald ein Passwort gesetzt ist, meldet sich jeder Besucher zuerst an.

## Die Anmeldung einschalten {#on}

Klick unter **Einstellungen > Konto & Sicherheit** auf **Passwort setzen**, siehe [Erster Start](../getting-started/first-start.md#password). Ab dann sehen alle die Anmeldeseite:

![Die Anmeldeseite: das Logo, der eingetippte Name anna, ein Passwortfeld, der Knopf Anmelden und Passwort vergessen?.](../assets/screenshots/sign-in.png)

Bei einem einzigen Konto fragt sie nur nach dem Passwort, bei mehreren auch nach dem Namen.

## Konto & Sicherheit {#account}

Die Karte **Anmeldung** hat für jeden Weg hinein einen Knopf: **Passwort setzen**, **Zwei-Faktor einrichten** und **Passkey hinzufügen**. Sobald ein Weg eingerichtet ist, wird er zu einer Zeile. Darunter folgen **Sitzungen**, **API-Tokens** und **Anmeldedienste**.

![Konto & Sicherheit mit Passwort: die Karte Anmeldung mit dem Passwort, der erneuten Passwortabfrage, eingeschalteter Zwei-Faktor-Authentifizierung mit 8 übrigen Wiederherstellungscodes und zwei Passkeys.](../assets/screenshots/account.png)

## Passwort ändern oder entfernen {#change}

Beides fragt nach deinem aktuellen Passwort.

- **Ändern** setzt ein neues. Jede Länge geht, unter 12 Zeichen weist dich die Seite aber darauf hin, dass es kurz ist. Alle anderen Sitzungen enden.
- **Passwort entfernen** öffnet CannonCommander wieder für alle. Das kann nur der Eigentümer, und nur solange kein anderes Konto ein Passwort hat. Zwei-Faktor-Authentifizierung, Passkeys, API-Tokens und Anmeldedienste fallen mit weg.

## Erneute Passwortabfrage {#ask}

Manche Änderungen brauchen eine Anmeldung aus den letzten 10 Minuten, oder aus den letzten 5, wenn du dich über einen Anmeldedienst angemeldet hast:

- ein neues API-Token, ein neuer Passkey oder MCP-Schlüssel
- die Zwei-Faktor-Authentifizierung einrichten oder neue Wiederherstellungscodes erzeugen
- einen Anmeldedienst hinzufügen oder ändern, seine Testanmeldung und den Dienst aus der `config.yaml` wieder einschalten
- für Admins ein neues Konto oder das Passwort eines anderen Kontos

Ist deine Anmeldung älter, fragt CannonCommander nach deinem Passwort, und die Eingabe zählt als neue Anmeldung. Die anderen Sitzungen abmelden, dein Passwort ändern oder die Zwei-Faktor-Authentifizierung umschalten zählt nicht. Ist **Bei Änderungen nach dem Passwort fragen** aus, schickt dich CannonCommander stattdessen neu zur Anmeldung. Das (i) neben dem Schalter nennt dieselben Änderungen.

## Sitzungen {#sessions}

Die Karte **Sitzungen** listet jeden angemeldeten Browser mit der Art der Anmeldung, seiner Adresse und wann er zuletzt da war. **Alle anderen abmelden** beendet jede Sitzung außer dieser. [API-Tokens](tokens.md) gelten weiter.

Eine Sitzung hält 30 Tage, oder sie endet nach 7 Tagen ohne Besuch.

## Falsche Passwörter {#limit}

- Nach fünf falschen Passwörtern für einen Namen wartet jeder weitere Versuch länger, bis zu einer Minute. So kann dich kein Fremder auf Dauer aussperren.
- Nach zehn falschen Versuchen von einer Adresse wartet diese Adresse 15 Minuten.

Hinter einem Reverse Proxy sagst du CannonCommander, welchem Proxy es trauen soll, damit es die echte Adresse sieht, siehe [Reverse Proxy](../configuration/reverse-proxy.md).

## Passwort vergessen {#reset}

1. Klick auf der Anmeldeseite auf **Passwort vergessen?**.
2. Öffne das Log des Containers. Auf Unraid klickst du im Docker-Tab auf das Symbol des Containers und wählst **Logs**. Die neueste Zeile mit `signin: someone asked to reset the password` endet mit dem Code, etwa `code=K7QM-3XRP-9DTA`.
3. Gib innerhalb von 10 Minuten den Code, deinen Namen und zweimal ein neues Passwort ein und klick auf **Passwort setzen**. Bei einem einzigen Konto fällt der Name weg.

Fragst du innerhalb einer Minute noch einmal, kommt kein neuer Code. Ein neuer Code lässt die früheren gültig, damit dir ein Fremder, der auf den Link klickt, deinen nicht verderben kann. Nach fünf falschen Codes wartet diese Adresse 10 Minuten.

Wer das alte Passwort kannte, hat sich vielleicht einen Weg hinein offengehalten. Deshalb passiert beim Zurücksetzen außerdem Folgendes:

- jede Sitzung und jedes API-Token endet, für alle Konten
- deine Passkeys, die Zwei-Faktor-Authentifizierung und die Verknüpfungen mit Anmeldediensten fallen weg
- die Anmeldedienste pausieren, bis du sie wieder einschaltest

Ein anderer Admin kann dir auch unter **Einstellungen > Benutzer & Gruppen** ein neues Passwort setzen.

## Anmeldedienste {#sso}

Man kann sich auch über Pocket ID, authentik, Authelia, Keycloak, Kanidm, Zitadel oder jeden anderen OpenID-Connect-Dienst anmelden, eingerichtet wie unter [Anmeldedienste](../configuration/oidc.md) beschrieben. Die Anmeldeseite zeigt dann seinen Knopf:

![Die Anmeldeseite mit dem Knopf für Pocket ID unter der Anmeldung mit Passwort.](../assets/screenshots/sign-in-oidc.png)
