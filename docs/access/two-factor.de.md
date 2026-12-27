# Zwei-Faktor und Passkeys

Beides steckt in der Karte **Anmeldung** unter **Einstellungen > Konto & Sicherheit**. Die Knöpfe bleiben grau, bis dein Konto ein Passwort hat.

![Konto & Sicherheit: die Karte Anmeldung mit dem Passwort, der erneuten Passwortabfrage, eingeschalteter Zwei-Faktor-Authentifizierung mit 8 übrigen Wiederherstellungscodes und zwei Passkeys.](../assets/screenshots/account.png)

## Zwei-Faktor-Authentifizierung einschalten {#totp}

1. Klick auf **Zwei-Faktor einrichten**.
2. Scann den QR-Code mit einer Authenticator-App, etwa Aegis, 2FAS oder deinem Passwortmanager. Du kannst den Schlüssel auch von Hand eintippen.
3. Gib die sechs Ziffern ein, die die App zeigt, und klick auf **Einschalten**.
4. Leg die zehn **Wiederherstellungscodes** an einen sicheren Ort und klick auf **Habe ich gesichert**. Jeder meldet dich einmal an, falls dein Handy fehlt.

Ab dann will CannonCommander nach dem Passwort noch einen Code. Die Karte zeigt eine Zeile für die Zwei-Faktor-Authentifizierung mit den übrigen Wiederherstellungscodes:

- **Neu erzeugen** ersetzt die Wiederherstellungscodes, und die alten gelten nicht mehr.
- **Ausschalten** fragt nach einem Code aus der App oder einem Wiederherstellungscode.

## Passkey hinzufügen {#passkeys}

Ein Passkey meldet dich mit deinem Fingerabdruck, deinem Gesicht oder der PIN deines Geräts an. Dein Passwort gilt weiter.

1. Klick auf **Passkey hinzufügen**.
2. Gib ihm einen Namen, etwa Laptop, und klick auf **Weiter**.
3. Bestätige im Fenster deines Browsers.

Beim nächsten Mal bietet dir der Browser den Passkey an, sobald du ins Passwortfeld klickst.

Browser binden einen Passkey an einen Domainnamen mit vertrauenswürdigem Zertifikat, etwa `https://files.example.com`. Unter einer einfachen `http://`-Adresse in deinem Netz bleibt der Knopf grau und sagt dir, warum. Ein Passkey, den du unter einer anderen Adresse angelegt hast, zeigt, unter welcher er funktioniert.

## Konten aus einem Anmeldedienst {#service}

Wer sich über einen [Anmeldedienst](../configuration/oidc.md) anmeldet, hat hier kein Passwort. Zwei-Faktor-Authentifizierung und Passkeys richtet man dann beim Dienst ein.

## Wenn du ausgesperrt bist {#locked}

- Handy verloren: melde dich mit einem Wiederherstellungscode an.
- Keine Codes mehr übrig: setz das Passwort über das Container-Log zurück, siehe [Passwort vergessen](sign-in.md#reset). Dabei geht auch die Zwei-Faktor-Authentifizierung aus.
