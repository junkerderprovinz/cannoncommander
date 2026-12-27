# Office-Dateien

CannonCommander zeigt Word-, Excel-, PowerPoint- und OpenDocument-Dateien von sich aus in der Vorschau. Mit einem eigenen Office-Server lassen sie sich auch im Browser bearbeiten, in der Schnellansicht und mit ++f3++.

## Einen Office-Server anbinden {#connect}

1. Öffne **Einstellungen > Anbindungen** und klick in der Karte **Office** auf **Office-Server wählen**.
2. Klick auf die Kachel deines Servers: OnlyOffice, Euro-Office oder Collabora.
3. Läuft dieser Server als Container neben CannonCommander, verbindet ihn schon der Klick. CannonCommander holt sich die Adresse und bei OnlyOffice und Euro-Office auch den JWT-Schlüssel aus dem Container, testet die Verbindung und speichert sie.
4. Sonst trägst du die **Server-Adresse** ein, unter der er im Browser antwortet, und bei OnlyOffice und Euro-Office den **JWT-Schlüssel** aus `JWT_SECRET` des Office-Containers. Ohne den Schlüssel weisen sie jede Datei ab. Klick auf **Verbinden**.

![Die Karte Office ohne angebundenen Office-Server und mit dem Knopf Office-Server wählen.](../assets/screenshots/office.png)

![Das Fenster Office-Server wählen mit den Kacheln Collabora Online, Euro-Office und OnlyOffice.](../assets/screenshots/office-tiles.png)

Der verbundene Server steht als Zeile mit **Testen**, **Bearbeiten** und **Entfernen** da. Öffne ein Dokument mit ++f3++ und wähl **In … öffnen** mit dem Namen deines Servers.

Um den Container zu finden, braucht CannonCommander den Docker-Socket `/var/run/docker.sock` in seinem Container, wie ihn das Unraid-Template unter **Docker socket** anbietet. CannonCommander liest hier nur daraus. In der Desktop-App, in einem Proxmox-Container und auf umbrelOS gibt es keinen Socket, dort trägst du die Adresse ein.

### Welche Adresse es nimmt {#address}

Ein Container kann unter mehreren Adressen erreichbar sein. CannonCommander probiert sie in dieser Reihenfolge und behält die erste, die antwortet:

- die WebUI-Adresse aus dem Unraid-Template oder eine `Host()`-Regel von Traefik,
- einen veröffentlichten Port auf dem Host, unter dem du CannonCommander geöffnet hast, etwa `http://tower.lan:9900`,
- die eigene Adresse des Containers in einem LAN-Netz wie `br0`,
- seine Adresse in einem Docker-Netz.

Ist CannonCommander über https geöffnet, kommt eine https-Adresse zuerst, weil der Browser einen Editor über einfaches http in einer https-Seite verweigert. Ist die gefundene Adresse nicht die, die dein Browser nutzt, etwa bei einem Reverse Proxy, änderst du nach dem Verbinden die **Server-Adresse**.

## Collabora {#collabora}

Collabora hat keinen JWT-Schlüssel. Welche Server Dokumente darin öffnen dürfen, legt seine Einstellung `aliasgroup1` fest. Ohne sie nimmt es den ersten Server, der sich meldet.

Arbeitet Collabora schon für eine andere App, etwa Nextcloud, trag die Adresse von CannonCommander in seine Einstellungen ein, zum Beispiel in die Umgebung des Containers:

```
aliasgroup1=https://cloud.example.com:443
aliasgroup2=http://tower.lan:8480
```

Nennt die Einstellung des Containers nur andere Server, sagt dir das Verbinden das und nennt die Adresse, die dazukommt. Starte Collabora danach neu.

Collabora liefert https von Haus aus mit einem eigenen Zertifikat aus, dem CannonCommander und der Browser nicht trauen. Hinter einem Reverse Proxy startest du es mit `extra_params=--o:ssl.enable=false --o:ssl.termination=true` und verbindest die https-Adresse des Proxys.

## Ein OnlyOffice-Server ohne JWT_SECRET {#own-secret}

Ein OnlyOffice-Container, der ohne `JWT_SECRET` gestartet wurde, denkt sich einen eigenen Schlüssel aus und behält ihn im Container. Deshalb fragt das Verbinden danach. Auslesen kannst du ihn mit

```
docker exec <container> /var/www/onlyoffice/documentserver/npm/json -f /etc/onlyoffice/documentserver/local.json 'services.CoAuthoring.secret.session.string'
```

und dann unter **JWT-Schlüssel** eintragen. Einfacher ist es, `JWT_SECRET` am Container zu setzen, und das übersteht auch ein Update.

## Was CannonCommander liest {#privacy}

Bei der Suche nach Office-Servern liest CannonCommander den Image-Namen, die Adressen und die Ports der laufenden Container. Die Umgebung sieht es sich nur bei Office-Containern an, und der Schlüssel verlässt den Server nicht: Die Seite erfährt nur, ob es einen gibt. Erst ein Klick auf die Kachel kopiert ihn in die Einstellungen von CannonCommander, an dieselbe Stelle wie einen Schlüssel, den du eintippst.

## Videos und Bilder {#media}

**Einstellungen > Dateiliste** hat die Karte **Videos und Bilder**:

- **Vorschaubilder** für Fotos und Videos, die ffmpeg im Hintergrund erzeugt.
- **Videos im Browser abspielen** wandelt Formate wie MKV beim Abspielen um. Das kostet Rechenzeit, deshalb ist es anfangs aus.

## ArrowLoop {#arrowloop}

[ArrowLoop](https://github.com/junkerderprovinz/arrowloop) plant wiederkehrende Abgleiche. Klick in seiner Karte auf **ArrowLoop anbinden** und gib seine Adresse und ein API-Token ein. Danach übergibt **In ArrowLoop planen** im [Fenster zum Synchronisieren](../using/compare.md#sync) ein Ordnerpaar an ArrowLoop. Sieht ArrowLoop die Freigaben unter anderen Pfaden, etwa `/data` statt `/mnt/user`, trag das Paar unter **Pfade** ein.

## Anbieter zum Teilen {#providers}

Unter **Einstellungen > Anbindungen** bindest du auch die Anbieter an, über die ein Freigabelink laufen kann, etwa CastleParcel, Nextcloud oder einen Cloud-Speicher. Siehe [Über einen Anbieter teilen](../using/shares.md#providers).
