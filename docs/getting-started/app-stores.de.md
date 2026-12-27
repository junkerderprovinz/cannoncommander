# App-Stores

CannonCommander steht in den App-Stores von MOS, ZimaOS, CasaOS und umbrelOS, und TrueNAS nimmt ihn als fertige Datei. Jede Installation zeigt den Speicherordner des jeweiligen Systems.

=== "MOS"

    1. Öffne den [MOS Hub](https://mos-official.net/apps.html?search=CannonCommander) auf deinem Server.
    2. Such nach **CannonCommander** und installier ihn.
    3. Öffne ihn aus der App-Liste. Er zeigt `/mnt/cache`.

=== "ZimaOS und CasaOS"

    1. Füg den [Community-Store](https://github.com/junkerderprovinz/zimaos-apps#install) zum App Store hinzu. Unter dem Link steht, wie es geht.
    2. Such nach **CannonCommander** und installier ihn.
    3. Öffne ihn aus dem Dashboard. Er zeigt `/DATA`.

=== "umbrelOS"

    1. Füg im umbrelOS App Store den [Community-App-Store](https://github.com/junkerderprovinz/umbrel-apps#install) hinzu.
    2. Installier **CannonCommander** daraus.
    3. Öffne ihn vom Startbildschirm. Er zeigt den Speicherordner von umbrelOS.

=== "TrueNAS"

    1. Kopier die [TrueNAS-Datei](https://github.com/junkerderprovinz/truenas-apps/blob/main/apps/cannoncommander.yaml).
    2. Öffne in TrueNAS **Apps**, dann **Discover Apps**, und wähl im Menü neben **Custom App** den Eintrag **Install via YAML**.
    3. Nenn die App `cannoncommander` und füg die Datei ein. Ersetz `tank` durch den Namen deines Pools und speichere.
    4. Öffne `http://<dein Server>:8480`. Er zeigt deine Pools.

Weitere Ordner fügst du unter **Einstellungen > Quellen** hinzu. Mehr dazu unter [Ordner](../configuration/folders.md).

Setz ein Passwort, bevor andere CannonCommander erreichen: [Erster Start](first-start.md).
