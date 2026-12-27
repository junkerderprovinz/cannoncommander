# Anmeldedienste

Die Leute können sich über einen OpenID-Connect-Dienst anmelden: Pocket ID, authentik, Authelia, Keycloak, Kanidm, Zitadel oder jeden anderen. Sein Knopf erscheint unter dem Passwort:

![Die Anmeldeseite mit dem Knopf für Pocket ID unter der Anmeldung mit Passwort.](../assets/screenshots/sign-in-oidc.png)

Du richtest einen in der App oder in `config.yaml` ein. In beiden Fällen muss `http.externalUrl` die Adresse von CannonCommander enthalten, damit der Dienst die Leute zurückschicken kann, siehe [Reverse Proxy](reverse-proxy.md#config). Für einen Dienst in `config.yaml` muss diese Adresse mit https beginnen, sonst startet CannonCommander nicht.

## In der App {#app}

Du kannst einen hinzufügen, bevor CannonCommander ein Passwort hat. Die erste gelungene Testanmeldung macht dann dein Konto beim Dienst zum Eigentümer und schaltet den Dienst ein. Ab da melden sich alle an. Schaltest du den letzten Dienst ab, ist CannonCommander wieder offen. Leg trotzdem auch ein Passwort fest, damit du noch hineinkommst, wenn der Dienst ausfällt.

1. Öffne **Einstellungen > Konto & Sicherheit** und klick in der Karte **Anmeldedienste** auf **Anmeldedienst hinzufügen**.
2. Wähl deinen Dienst aus der Liste oder **Anderer Anmeldedienst** für jeden anderen.
3. Leg beim Dienst eine Anwendung für CannonCommander an und gib ihr die **Weiterleitungsadresse**, die das Formular zeigt (der Knopf daneben kopiert sie).
4. Trag die **Adresse** des Dienstes, die **Client-ID** und das **Client-Secret** ein. Fügst du beides in **Client-ID** ein, füllt das beide Felder, ob als zwei Zeilen, als `id:secret` oder als das JSON, das viele Dienste ausgeben.
5. Wähl die **Rolle für Neue**. Die bekommt jeder, den der Dienst zum ersten Mal hereinlässt. Die Vorgabe ist Nutzer.
6. Klick auf **Testanmeldung** und melde dich beim Dienst an. Sobald das klappt, schaltet sich der Dienst ein, und sein Knopf erscheint auf der Anmeldeseite.

Unter **Weitere Einstellungen** findest du **Name auf der Anmeldeseite**, **Scopes** sowie die Claims in **Name aus** und **Gruppen aus**. Die Dienste aus der Liste füllen das für dich aus.

## In config.yaml {#config}

Für die Dienste aus der Liste reicht die Kurzform, denn CannonCommander erkennt sie an ihrer Adresse:

```yaml
http:
  externalUrl: "https://files.example.com"
auth:
  methods:
    oidc:
      enabled: true
      issuerUrl: "https://id.example.com"
      clientId: "cannoncommander"
      clientSecret: "the secret from your service"
```

Gib dem Dienst diese Weiterleitungsadresse und starte dann den Container neu:

```text
https://files.example.com/api/auth/oidc/callback
```

Der Dienst erscheint unter **Anmeldedienste** mit dem Vermerk **aus der config.yaml**. Ändern kannst du ihn in der Datei.

!!! note "Ohne Passwort geschlossen"
    Mit einem Dienst in `config.yaml` bleibt CannonCommander geschlossen, auch bevor jemand ein Passwort hat. Nur der Dienst lässt die Leute herein.

### Alle Schlüssel {#keys}

| Schlüssel | Was er tut |
|---|---|
| `enabled` | Schaltet den Dienst ein. |
| `issuerUrl`, `clientId`, `clientSecret` | Die Anwendung bei deinem Dienst. |
| `name` | Der Name auf dem Knopf, etwa `Family login`. Bleibt das leer, gilt der Name des Dienstes. |
| `provider` | Die Art des Dienstes, wenn er nicht erkannt wird: `pocket-id`, `authentik`, `authelia`, `keycloak`, `kanidm`, `zitadel` oder `custom`. |
| `scopes` | Was CannonCommander anfragt. Bleibt das leer, gelten die üblichen Scopes des Dienstes. |
| `userIdentifier` | Der Claim, der zum Kontonamen wird. Bleibt das leer, gilt der des Dienstes, meist `preferred_username`. |
| `groupsClaim` | Der Claim mit den Gruppen. Bleibt das leer, gilt der des Dienstes, meist `groups`. |
| `adminGroup`, `userGroups` | Wer Admin wird und wer hereinkommt, siehe unten. |
| `caFile` | Eine PEM-Datei mit der Zertifizierungsstelle eines Dienstes, der mit deinem eigenen Zertifikat läuft. |

Ein Dienst mit deinem eigenen Zertifikat braucht `caFile`. Mit `disableVerifyTLS` startet CannonCommander nicht.

Ein nicht erkannter Dienst mit eigenem Namen und deinem eigenen Zertifikat:

```yaml
oidc:
  enabled: true
  name: "Family login"
  provider: "custom"
  issuerUrl: "https://login.example.com"
  clientId: "cannoncommander"
  clientSecret: "the secret from your service"
  caFile: "/config/my-ca.pem"
```

### Wer hereinkommt {#who}

- Eine erste Anmeldung legt ein Konto mit der Rolle Nutzer an.
- Mitglieder von `adminGroup` werden Admins. Wer die Gruppe verlässt, ist bei der nächsten Anmeldung wieder Nutzer.
- `userGroups` lässt nur die Gruppen herein, die du aufführst.

### Das Secret aus der Datei heraushalten {#env}

Client-ID und Secret können stattdessen aus den Variablen `CC_OIDC_CLIENT_ID` und `CC_OIDC_CLIENT_SECRET` kommen.

## Nach dem Zurücksetzen des Passworts {#reset}

Ein [Zurücksetzen über das Container-Log](../access/sign-in.md#reset) pausiert jeden Anmeldedienst. Klick beim Dienst auf **Wieder einschalten** oder, bei einem in der App hinzugefügten, auf **Testanmeldung**.
