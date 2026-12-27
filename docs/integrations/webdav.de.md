# WebDAV

Mit dem WebDAV-Server bindest du deine Dateien als Laufwerk ein, im Dateimanager deines Rechners oder in einer App auf dem Handy. Es gelten dieselben Benutzer und [Zugriffsregeln](../access/rules.md).

## Einschalten {#on}

1. Öffne **Einstellungen > Freigaben**.
2. Schalte in der Karte **WebDAV** den **WebDAV-Server** ein.
3. Kopier die **Adresse**. Sie endet auf `/dav/`.

![Die Karte WebDAV mit eingeschaltetem WebDAV-Server und seiner Adresse http://nas.local:8480/dav/.](../assets/screenshots/webdav.png)

## Einen Client verbinden {#clients}

Melde dich mit deinem Namen und Passwort an. Clients schicken beides bei jeder Anfrage mit, nimm also außerhalb deines eigenen Netzes https.

Nimm ein [API-Token](../access/tokens.md) als Passwort, wenn dein Konto die [Zwei-Faktor-Authentifizierung](../access/two-factor.md) nutzt oder sich über einen [Anmeldedienst](../configuration/oidc.md) anmeldet. Mit einem Token zum Lesen ist das Laufwerk schreibgeschützt. Falsche Passwörter aus einem WebDAV-Client zählen für deinen Namen genau wie im Browser: Nach fünf wartet jeder weitere Versuch etwas länger, bis zu einer Minute. Trag ein neues Passwort bald nach dem Ändern auch in deine Clients ein.

=== "Windows"

    Der Windows Explorer bindet ein WebDAV-Laufwerk nur über https ein. Stell CannonCommander also zuerst hinter einen [Reverse Proxy](../configuration/reverse-proxy.md) mit Zertifikat, dann:

    1. Klick im Explorer mit rechts auf **Dieser PC** und wähl **Netzlaufwerk verbinden**.
    2. Gib als Ordner `https://files.example.com/dav/` ein.
    3. Hak **Verbindung mit anderen Anmeldeinformationen herstellen** an und melde dich an.

=== "macOS"

    1. Wähl im Finder **Gehe zu > Mit Server verbinden** oder drück ++cmd+k++.
    2. Gib `http://nas.local:8480/dav/` ein und klick auf **Verbinden**.
    3. Melde dich an.

=== "Linux"

    In den meisten Dateimanagern tippst du die Adresse mit `dav://` davor in die Adresszeile:

    ```text
    dav://nas.local:8480/dav/
    ```

    Für eine https-Adresse nimmst du `davs://`.

=== "rclone"

    ```sh
    rclone config create cc webdav url=http://nas.local:8480/dav/ vendor=other user=anna pass=$(rclone obscure 'your-password')
    rclone ls cc:
    ```

Im eigenen Netz geht für macOS, Linux, rclone und Apps auf dem Handy auch einfaches http.

## Hinter einem Reverse Proxy {#proxy}

Der Proxy muss den Header `Host` unverändert weitergeben, weil WebDAV ihn prüft. Siehe [Reverse Proxy](../configuration/reverse-proxy.md).
