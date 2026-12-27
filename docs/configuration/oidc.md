# Sign-in services

People can sign in through an OpenID Connect service: Pocket ID, authentik, Authelia, Keycloak, Kanidm, Zitadel or any other. Its button shows below the password:

![The sign-in page with the Pocket ID button below the password sign-in.](../assets/screenshots/sign-in-oidc.png)

Set one up in the app or in `config.yaml`. Either way, `http.externalUrl` must hold CannonCommander's address so the service can send people back, see [Reverse proxy](reverse-proxy.md#config). For a service in `config.yaml` that address must be https, or CannonCommander does not start.

## In the app {#app}

You can add one before CannonCommander has a password. The first successful test sign-in then makes your account at the service the owner and turns the service on, and from then on everyone signs in. Turning the last service off opens CannonCommander again. Set a password as well, so you still get in when the service is down.

1. Open **Settings > Account & security** and click **Add a sign-in service** in the **Sign-in services** card.
2. Pick your service from the list, or **Other sign-in service** for any other.
3. Create an application for CannonCommander at the service and give it the **Redirect address** the form shows (the button next to it copies it).
4. Fill in the service's **Address**, the **Client ID** and the **Client secret**. Pasting both into **Client ID** fills both fields, as two lines, as `id:secret` or as the JSON many services hand out.
5. Pick the **Role for newcomers**, given to everyone the service lets in for the first time. The default is User.
6. Click **Test sign-in** and sign in at the service. Once that works, the service turns on and its button shows up on the sign-in page.

**More settings** holds the **Name on the sign-in page**, the **Scopes**, and the claims in **Name from** and **Groups from**. The services in the list fill these in for you.

## In config.yaml {#config}

For the services in the list the short form is enough, since CannonCommander recognises them by their address:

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

Give the service this redirect address, then restart the container:

```text
https://files.example.com/api/auth/oidc/callback
```

The service shows up in **Sign-in services** marked **from config.yaml**. Change it in the file.

!!! note "Closed without a password"
    With a service in `config.yaml`, CannonCommander stays closed even before anyone has a password. Only the service lets people in.

### All keys {#keys}

| Key | What it does |
|---|---|
| `enabled` | Switches the service on. |
| `issuerUrl`, `clientId`, `clientSecret` | The application at your service. |
| `name` | The name on the button, such as `Family login`. Empty takes the service's own name. |
| `provider` | The kind of service when it is not recognised: `pocket-id`, `authentik`, `authelia`, `keycloak`, `kanidm`, `zitadel` or `custom`. |
| `scopes` | What CannonCommander asks for. Empty takes the service's usual scopes. |
| `userIdentifier` | The claim that becomes the account name. Empty takes the service's, usually `preferred_username`. |
| `groupsClaim` | The claim with the groups. Empty takes the service's, usually `groups`. |
| `adminGroup`, `userGroups` | Who becomes an admin and who gets in, see below. |
| `caFile` | A PEM file with the certificate authority of a service that runs on your own certificate. |

A service on your own certificate needs `caFile`. CannonCommander does not start with `disableVerifyTLS`.

An unrecognised service with its own name and your own certificate:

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

### Who gets in {#who}

- A first sign-in creates an account with the role User.
- Members of `adminGroup` become admins. Whoever leaves the group is a user again at the next sign-in.
- `userGroups` lets in only the groups you list.

### Keep the secret out of the file {#env}

The client ID and secret can come from the variables `CC_OIDC_CLIENT_ID` and `CC_OIDC_CLIENT_SECRET` instead.

## After a password reset {#reset}

A [reset through the container log](../access/sign-in.md#reset) pauses every sign-in service. Click **Turn on again** on the service, or **Test sign-in** for one added in the app.
