# Benutzer und Gruppen

Gib jeder Person ein eigenes Konto, mit einer Rolle und einem Ordner, in dem sie bleibt.

![Einstellungen, Benutzer & Gruppen: Junker der Provinz als Admin, Anna als Nutzer in fotos, Gast mit Nur lesen in filme, dazu die Gruppen admins und familie.](../assets/screenshots/users.png)

## Benutzer anlegen {#add}

1. Öffne **Einstellungen > Benutzer & Gruppen** und klick auf **Benutzer anlegen**.
2. Füll aus:
    - **Anmeldename**: Kleinbuchstaben, etwa `lena`.
    - **Anzeigename**: so erscheint der Name in der Oberfläche.
    - **Rolle**: Admin, Nutzer oder Nur lesen.
    - **Bereich**: der Ordner, den die Person sieht, mit allem darunter.
    - **Gruppen**: schalte die Gruppen ein, zu denen die Person gehört.
    - **Passwort**: zweimal eingetippt. Jede Länge geht, und unter 12 Zeichen sagt dir das Fenster, dass es kurz ist.
3. Klick auf **Anlegen**.

![Das Fenster Benutzer anlegen: Anmeldename lena, Anzeigename Lena, die Rolle Nutzer, der Bereich /mnt/user, die Gruppen und das Passwort.](../assets/screenshots/user-add.png)

## Rollen {#roles}

| Rolle | Darf |
|---|---|
| Admin | Alles, auch die Einstellungen. Sieht die Platten und Pools unter `/mnt` |
| Nutzer | Mit den Dateien im eigenen Bereich arbeiten: kopieren, verschieben, umbenennen, löschen, teilen |
| Nur lesen | Ansehen und herunterladen |

Der Eigentümer, also das Konto, das das erste Passwort gesetzt hat, bleibt immer Admin. Niemand kann es sperren oder entfernen.

## Gruppen {#groups}

Eine Gruppe fasst Personen zusammen, damit eine [Zugriffsregel](rules.md) für alle auf einmal gilt. Klick auf **Gruppe anlegen**, gib ihr einen Namen und schalte ihre **Mitglieder** ein. Im Fenster eines Benutzers findest du dieselben Schalter unter **Gruppen**.

## Ein Passwort ändern {#password}

Öffne den Benutzer und klick neben **Passwort** auf **Neu setzen**. Das neue Passwort meldet die Person überall ab. Schalte **Auch Tokens und Passkeys beenden** ein, um auch die wegzunehmen. Dein eigenes Passwort änderst du unter [Konto & Sicherheit](sign-in.md#change).

## Sitzungen, Tokens und Passkeys {#access}

Öffne den Benutzer und klick neben **Zugänge** auf **Ansehen**. Das Fenster listet die Sitzungen, API-Tokens und Passkeys der Person. Beende sie einzeln oder alle zusammen mit **Alle Zugänge beenden**. Das Passwort bleibt.

## Einen Benutzer sperren {#block}

Öffne den Benutzer und schalte **Gesperrt** ein. Das Konto kann sich nirgends mehr anmelden, bis du den Schalter wieder ausschaltest, und seine Sitzungen und API-Tokens enden.

## Einen Benutzer entfernen {#remove}

Öffne **Weitere Aktionen** in der Zeile des Benutzers und wähl **Entfernen**. Seine Dateien bleiben, wo sie sind, und seine Freigabelinks gehen nicht mehr.

In der Desktop-App gibt es keine Benutzer. Sie läuft nur für dich, siehe [Desktop-App](../desktop-app.md).
