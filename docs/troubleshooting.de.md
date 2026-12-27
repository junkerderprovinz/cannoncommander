# Fehlersuche

Die meisten Probleme liegen an einer Einbindung, an den Rechten oder an einer Einstellung im Proxy.

## Erster Blick {#first}

**Einstellungen > Info** zeigt die Version, ob ein Update da ist und ob die Hilfsprogramme vorhanden sind.

![Einstellungen, Info: die Version, Updates, die Hilfsprogramme rclone, ffmpeg, 7-Zip, MuPDF und Ghostscript und die Karte Hilfe mit GitHub, Discord, Handbuch und Fehlerbericht.](assets/screenshots/info.png)

## Häufige Probleme {#common}

??? question "Ich sehe keine Dateien oder nur manche Shares"
    CannonCommander zeigt die Ordner unter `/mnt/user`, prüf also, ob `/mnt` in den Container eingebunden ist. Auf einem anderen Server fügst du deine Ordner unter **Einstellungen > Quellen** hinzu, siehe [Ordner](configuration/folders.md).

??? question "Eine Platte oder ein Pool fehlt"
    Platten und Pools sind nur für Admins. Füg eine unter **Einstellungen > Quellen** hinzu, um sie zu durchsuchen. Auf Unraid braucht die Einbindung von `/mnt` den Zugriffsmodus **RW/Slave**, sonst bleiben später eingehängte Platten unsichtbar.

??? question "Zugriff verweigert beim Kopieren oder Löschen"
    Der Server schreibt als `PUID:PGID`, dieser Benutzer braucht also Schreibrechte auf den Ordner, siehe [Rechte](configuration/permissions.md). **Werkzeuge > Rechte wie Unraid setzen** gibt dir Dateien zurück, die ein Container als root geschrieben hat.

??? question "Dateien, die ich geschrieben habe, lassen sich über SMB nicht ändern"
    Lass `UMASK` auf Unraid bei `000`, dann passen neue Dateien zu den Rechten des Shares.

??? question "Ein Fernziel wird nicht eingehängt"
    Der Container braucht `/dev/fuse` und `SYS_ADMIN`, auf Debian und Ubuntu auch `--security-opt apparmor:unconfined`. Siehe [Fernziele](remote-storage.md#needs).

??? question "Die Liste aktualisiert sich nicht, Aufgaben scheinen festzuhängen"
    Die Live-Updates laufen über Server-Sent Events. Schalte in deinem Reverse Proxy das Puffern der Antworten ab, siehe [Reverse Proxy](configuration/reverse-proxy.md).

??? question "WebDAV oder Passkeys scheitern hinter dem Proxy"
    Der Proxy muss den Header `Host` unverändert weitergeben.

??? question "Windows bindet das WebDAV-Laufwerk nicht ein"
    Der Windows Explorer bindet WebDAV nur über https ein. Siehe [WebDAV](integrations/webdav.md).

??? question "Hier lässt sich kein Passkey hinzufügen"
    Browser binden einen Passkey an einen Domainnamen mit vertrauenswürdigem Zertifikat. Öffne CannonCommander über seine https-Adresse.

??? question "Freigabelinks zeigen auf die falsche Adresse"
    Setz `externalUrl` in `config.yaml`, siehe [Reverse Proxy](configuration/reverse-proxy.md#config).

??? question "Videos spielen nicht ab"
    Schalte **Videos im Browser abspielen** unter **Einstellungen > Dateiliste** ein, dann werden MKV und ähnliche Formate beim Abspielen umgewandelt.

??? question "Die Desktop-App aktualisiert sich nicht"
    Schau in `update.log` im [Datenordner](desktop-app.md#data) der App. Unter Windows schreibt die Kopie, die für alle Benutzer installiert ist, nach `%ProgramData%\CannonCommander\update.log`. Das Flatpak aktualisiert sich nur über `flatpak update`.

??? question "Ich habe mein Passwort vergessen"
    Klick auf der Anmeldeseite auf **Passwort vergessen?** und hol dir den Code aus dem Container-Log, siehe [Passwort vergessen](access/sign-in.md#reset). Ein anderer Admin kann dir auch unter **Einstellungen > Benutzer & Gruppen** ein neues Passwort setzen.

## Das Aktivitätsprotokoll {#activity}

**Gehe zu > Aktivität** zeigt, wer wann was getan hat: Kopien, Umbenennungen, Uploads, Freigaben, Anmeldungen, Löschungen und neue Tokens.

![Das Aktivitätsprotokoll: sieben Einträge mit Was, Wer, der Art und Wann, etwa eine Kopie, eine Umbenennung, ein Upload und eine Anmeldung.](assets/screenshots/activity.png)

## Das Log {#log}

**Einstellungen > System > Protokoll** legt die Stufe fest: Nur Fehler, Normal oder Ausführlich. Lies es im Container-Log im Docker-Tab von Unraid oder mit `docker logs cannoncommander`. Die Desktop-App schreibt `cannoncommander.log` in ihren [Datenordner](desktop-app.md#data).

## Ein Problem melden {#report}

1. Klick als Admin auf der Karte Hilfe unter **Einstellungen > Info** auf **Fehlerbericht**. Das lädt eine ZIP-Datei herunter mit dem System und seinen Grenzen, einem CPU-Profil über fünf Sekunden, Goroutinen und Speicher, den Hilfsprogrammen, den Quellen und ihrem Index, deinen Einstellungen ohne Geheimnisse, den Aufgaben und dem letzten Log. `manifest.json` listet, was herausgenommen wurde, und `summary.md` sagt, was falsch aussieht.
2. [Öffne ein Issue](https://github.com/junkerderprovinz/cannoncommander/issues) und häng die Datei an.

Das Log in der ZIP-Datei beginnt beim letzten Start. Wenn der Container nach dem Problem neu gestartet ist, häng auch die Zeilen aus `docker logs` an.

Fragen sind auf [Discord](https://discord.gg/derwJMJtb2) und im [Support-Thread](https://forums.unraid.net/topic/201231-support-junkerderprovinz-cannoncommand/) willkommen.
