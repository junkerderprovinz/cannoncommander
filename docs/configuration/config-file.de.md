# Die Konfigurationsdatei

Die meisten Einstellungen findest du in der Oberfläche unter **Einstellungen**. Ein paar, etwa die Proxy-Einrichtung, gibt es nur in `/config/config.yaml`. Die Datei legt der Container beim ersten Start mit guten Vorgaben an.

## config.yaml bearbeiten {#edit}

1. Öffne die Datei in deinem appdata-Ordner mit einem beliebigen Texteditor, auf Unraid `/mnt/user/appdata/cannoncommander/config.yaml`.
2. Ändere, was du brauchst.
3. Starte den Container neu.

CannonCommander öffnet seinen eigenen Datenordner selbst nicht, siehe [Sicherheit](../security.md). Bearbeite die Datei über SMB oder SSH.

## Was drinsteht {#keys}

| Abschnitt | Zum Beispiel | Siehe |
|---|---|---|
| `server.sources` | Die Ordner, die angezeigt werden | [Ordner](folders.md) |
| `http` | `externalUrl`, `baseURL`, vertrauenswürdige Proxys | [Reverse Proxy](reverse-proxy.md) |
| `auth.methods.password` | `minLength`, die Länge, unter der die Seite ein Passwort kurz nennt (12). Abgelehnt wird keines | [Anmelden](../access/sign-in.md) |
| `auth.methods.oidc` | Ein Anmeldedienst wie Pocket ID | [Anmeldedienste](oidc.md) |

## Einstellungen sichern und umziehen {#export}

Ein Admin kann alle Einstellungen in eine Datei sichern und auf einem anderen Server laden:

1. Öffne **Einstellungen > System**.
2. Unter **Einstellungen sichern** schreibt **Exportieren** sie in eine Datei.
3. Auf dem neuen Server liest **Importieren** sie wieder ein.

![Einstellungen, System: Einstellungen sichern mit Exportieren und Importieren, die Protokollstufe und der Neustart.](../assets/screenshots/system.png)

Die Karte **Dienst** auf derselben Seite stellt die Stufe für das **Protokoll** ein und hat **Neu starten**.

## Umgebungsvariablen {#env}

| Variable | Was sie tut |
|---|---|
| `PUID`, `PGID`, `UMASK` | Wem neue Dateien gehören, siehe [Rechte](permissions.md) |
| `TZ` | Zeitzone, etwa `Europe/Berlin` |
| `CC_PORT` | Port im Container, hat Vorrang vor `http.port` in der Datei. Mit einem Wert außerhalb von 1 bis 65535 startet CannonCommander nicht |
| `CC_UNRAID_SOCKET` | `true` erlaubt das Schlafenlegen der Platten und Unraid-Benachrichtigungen, siehe [Unraid-Extras](unraid.md) |
| `CC_OIDC_CLIENT_ID`, `CC_OIDC_CLIENT_SECRET` | Halten die OIDC-Zugangsdaten aus der Datei heraus |
