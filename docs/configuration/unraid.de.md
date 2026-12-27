# Unraid-Extras

Auf Unraid liest CannonCommander Unraids eigene Sicht auf das Array. So kann es dich warnen, bevor eine Kopie schiefgeht.

## Was sofort funktioniert {#always}

- **Cache-Abzeichen**: Dateien, die noch auf dem Cache warten, tragen das Abzeichen **Cache**, und **Ansicht > Nur auf dem Cache** zeigt nur diese.
- **Schlafende Platten**: Heruntergefahrene Platten schlafen weiter. Platten und Pools werden nie für die Suche eingelesen, und eine Kopie, die eine aufwecken würde, sagt das vorher.
- **Paritätsprüfung**: Kopien können warten, bis eine laufende Prüfung fertig ist, siehe [Kopieren und verschieben](../using/jobs.md#unraid).
- **Platz auf den Platten**: Eine Kopie, die nicht auf die Platten des Shares passt, wird gestoppt, bevor sie anfängt.
- **Disk-Share und User-Share**: Eine Kopie, die `/mnt/disk1` und `/mnt/user` mischt, würde die Datei zerstören, deshalb wird sie gestoppt.
- **Ordner bündeln**: **Werkzeuge > Ordner bündeln** verschiebt einen Ordner, der über mehrere Platten verteilt ist, auf eine einzige. Dann wacht beim Abspielen nur diese Platte auf. Damit kannst du auch eine Platte leeren, bevor du sie tauschst.

![Das Menü Werkzeuge mit Ordner bündeln, Rechte wie Unraid setzen und Platten schlafen legen.](../assets/screenshots/menu-tools.png)

## Platten schlafen legen und Benachrichtigungen {#write}

Zum Schlafenlegen der Platten und für Unraid-Benachrichtigungen braucht CannonCommander einen Socket und Dateien, die root gehören. Deshalb ist beides anfangs aus. So schaltest du es ein:

1. Bearbeite den Container in Unraid und klick auf **Show more settings**.
2. Setz **Unraid write access** auf `true`.
3. Trag `/var/run/emhttpd.socket` bei **emhttpd socket** ein.
4. Für Benachrichtigungen trägst du außerdem `/tmp/notifications` bei **Unraid notifications** ein.
5. Übernimm die Änderung.

Ohne die Unraid-Vorlage setzt du die Variable `CC_UNRAID_SOCKET=true` und bindest beide Pfade unter demselben Pfad in den Container ein.

Danach funktioniert **Werkzeuge > Platten schlafen legen**, und **Auch an Unraid melden** unter **Einstellungen > Allgemein** schickt eine Benachrichtigung, wenn eine Aufgabe fertig ist. Diese Aktionen sehen nur Admins.

!!! warning "Achtung"
    Der emhttpd-Socket steuert das ganze Array. Schalte das nur ein, wenn du allen mit einem Admin-Konto vertraust.

## Abstellkammer {#storeroom}

**Speicherbelegung > Abstellkammer** listet auf, was nichts auf dem Server nutzt: Vorlagen ohne Container, Compose-Stacks ohne Container, appdata-Ordner, die nirgends genannt werden, gestoppte Container, die niemand verwaltet, ungenutzte Netzwerke und anonyme Volumes sowie Images, die kein Container nutzt und die sich neu herunterladen lassen. Um sie zu finden, fragt CannonCommander Docker:

1. Bearbeite den Container in Unraid und klick auf **Show more settings**.
2. Trag `/var/run/docker.sock` bei **Docker socket** ein.
3. Wenn du auch wegräumen willst, schalte den [Schreibzugriff auf Unraid](#write) ein. Für Vorlagen und Compose-Stacks füllst du außerdem **Docker templates** und **Compose stacks** aus. Nur diese beiden Ordner werden beschreibbar, der Rest von `/boot/config` bleibt nur lesbar.
4. Übernimm die Änderung.

Der Benutzer von CannonCommander tritt beim Start des Containers der Gruppe `docker` des Sockets bei, mehr ist nicht nötig.

Im Zweifel bleibt ein Ordner von der Liste. Er taucht nur auf, wenn kein Container ihn einbindet, keine Vorlage, kein Stack und kein Plugin ihn erwähnt, kein Container, keine Vorlage und kein Stack seinen Namen trägt und er sich seit 30 Tagen nicht geändert hat. Ein Stack gilt nur dann als ungenutzt, wenn kein Container zu ihm gehört, weder laufend noch gestoppt.

Alles kommt zuerst in die Abstellkammer, und von dort holst du es wieder zurück. Nur Images und der Build-Cache werden endgültig entfernt, weil sie sich neu herunterladen oder bauen lassen. CannonCommander zeigt vorher, was es tun wird, und fragt nach.

Über denselben Socket findet die Karte **Office** Office-Server, die neben CannonCommander laufen, siehe [Office-Dateien](../integrations/office.md#connect). Die Dialoge zum Verschieben, Umbenennen und Löschen nutzen ihn außerdem, um die Container zu nennen, die einen Ordner nutzen, jeweils mit dem Pfad, unter dem der Container ihn sieht.

!!! warning "Achtung"
    Der Docker-Socket steuert jeden Container. Binde ihn nur ein, wenn du allen mit einem Admin-Konto vertraust.
