# Freigabelinks

Ein Freigabelink öffnet eine Datei oder einen Ordner in jedem Browser, ohne Konto.

## Eine Datei oder einen Ordner freigeben {#share}

1. Setz den Cursor auf die Datei oder den Ordner und wähl **Datei > Freigeben** oder **Freigeben** im Kontextmenü.
2. Stell ein, was du brauchst:
    - **Adresse**: Tipp das Ende selbst ein, etwa `holiday-2026`, oder klick auf den Würfel für ein neues.
    - **Nachricht an die Gegenseite**: ein Gruß, der über den Dateien steht.
    - **Gültig**: 1 Tag, 7 Tage, 30 Tage oder unbegrenzt.
    - **Download-Limit**: Nach so vielen Downloads funktioniert der Link nicht mehr.
    - **Mit Passwort**: wird abgefragt, bevor die Dateien erscheinen. Jede Länge geht, aber unter 12 Zeichen warnt das Feld, dass es kurz ist.
    - **Nachricht beim Öffnen**: Du bekommst hier und in Unraid eine Benachrichtigung, wenn jemand den Link öffnet.
    - **Hochladen erlauben** (nur bei Ordnern): Besucher können Dateien hinzufügen, aber nicht sehen oder löschen, was schon da ist.
3. Klick auf **Link erstellen** und kopier ihn oder lass dir seinen QR-Code zeigen.

![Der Dialog zum Freigeben eines Urlaubsfotos: die Adresse, eine Nachricht an die Gegenseite, 7 Tage gültig, kein Download-Limit und Schalter für ein Passwort und eine Nachricht beim Öffnen.](../assets/screenshots/share.png)

## Über einen Anbieter teilen {#providers}

Ein Anbieter kann den Link stattdessen bereitstellen, dann müssen Besucher deinen Server nicht erreichen.

1. Klick unter **Einstellungen > Anbindungen > Teilen über** auf **Anbieter anbinden** und wähl einen aus: CastleParcel, Gokapi, Zipline oder Nextcloud, eine Cloud wie Google Drive, Dropbox, OneDrive, pCloud, MEGA oder Box über eines deiner [Fernziele](../remote-storage.md) oder jedes andere Fernziel, dessen Anbieter öffentliche Links herausgibt.
2. Füll aus, was der Dialog verlangt, etwa die Adresse und ein Token, und klick auf **Verbinden**.
3. Beim Freigeben wählst du den Anbieter oben im Dialog. **Als Standard** schickt neue Links zuerst über ihn.

Der Anbieter bekommt eine Kopie der Dateien. CastleParcel bekommt sie verschlüsselt, und nur der Link kennt den Schlüssel. Eine Cloud legt sie in `CannonCommander/Shared` ab. Manche Anbieter kennen kein Ablaufdatum, kein Download-Limit oder kein Passwort, und der Dialog sagt, welche. Trennst du einen Anbieter, bleiben die Links bei ihm bestehen.

## Dateien aus mehreren Ordnern freigeben {#collection}

1. Markier Dateien in beliebigen Ordnern oder Suchergebnissen und wähl **In die Sammelmappe** im Menü Datei oder im Kontextmenü, nach einem Rechtsklick mit ++shift++.
2. **Datei > Sammelmappe** oder **Sammelmappe** in der Seitenleiste zeigt, was darin liegt.
3. **Gemeinsam freigeben** erstellt einen Link, der alle Dateien in einem Ordner zeigt. Die Dateien bleiben, wo sie sind.

## Deine Links verwalten {#manage}

**Gehe zu > Freigaben** oder **Einstellungen > Freigaben** listet jeden Link mit seinen Aufrufen, dem Ablauf und den Grenzen, zum Kopieren, Verlängern oder Widerrufen. Ein widerrufener CastleParcel-Link verschwindet auch bei CastleParcel.

![Einstellungen, Freigaben: der Ordner Urlaub mit noch 25 Tagen, Passwort und 14 Aufrufen, ein PDF mit noch 6 Tagen und höchstens 5 Downloads, darunter der Schalter für WebDAV.](../assets/screenshots/settings-shares.png)

Hinter einem Reverse Proxy setzt du `externalUrl`, damit die Links auf die richtige Adresse zeigen, siehe [Reverse Proxy](../configuration/reverse-proxy.md).

Die Desktop-App hat keine Freigabelinks, denn sie würden auf deinen eigenen Rechner zeigen.
