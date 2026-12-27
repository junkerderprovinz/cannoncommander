# Reverse Proxy

Um CannonCommander von außerhalb deines Netzes zu erreichen, stell es hinter einen Reverse Proxy mit https oder nutz ein VPN. Nginx Proxy Manager, SWAG, Traefik und Caddy funktionieren alle.

## Drei Dinge, auf die es ankommt {#rules}

1. **Reich den `Host`-Header unverändert weiter.** WebDAV und Passkeys vergleichen ihn mit der Adresse, die du aufrufst. Ein Proxy, der ihn umschreibt, macht beides kaputt.
2. **Schalte das Puffern der Antworten ab.** Die Live-Aktualisierungen laufen über Server-Sent Events, und ein puffernder Proxy hält sie zurück.
3. **Trag den Proxy bei CannonCommander ein.** Dann sehen die Anmeldegrenzen die echte Adresse des Clients, und Freigabelinks zeigen an die richtige Stelle.

## Den Proxy bei CannonCommander eintragen {#config}

Füg das in `/config/config.yaml` ein und starte den Container neu:

```yaml
http:
  externalUrl: "https://files.example.com"
  trustProxyHeaders: true
  trustedProxies:
    - 192.168.1.10
```

- `externalUrl`: die Adresse, die die Leute aufrufen.
- `trustedProxies`: die Adresse deines Proxys.

Freigabelinks nutzen dann diese Adresse:

![Der Freigabedialog mit der Adresse des neuen Links.](../assets/screenshots/share.png)

## Ein Unterpfad {#subpath}

Für eine Adresse wie `https://example.com/files/` setzt du unter `http` zusätzlich `baseURL`:

```yaml
http:
  baseURL: "/files/"
```

## Beispiel für Caddy {#caddy}

```text
files.example.com {
    reverse_proxy 192.168.1.20:8480 {
        flush_interval -1
    }
}
```

`flush_interval -1` schaltet das Puffern ab, und den `Host`-Header reicht Caddy von sich aus weiter.

## Beispiel für Nginx {#nginx}

```nginx
location / {
    proxy_pass http://192.168.1.20:8480;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_buffering off;
    client_max_body_size 0;
}
```

In Nginx Proxy Manager fügst du die Zeilen ab `proxy_buffering` in den Reiter **Advanced** des Proxy-Hosts ein.
