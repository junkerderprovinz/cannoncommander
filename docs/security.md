# Security

CannonCommander can read, change and delete everything you map into it, so it deserves the same care as the Unraid web interface.

## The short checklist {#checklist}

1. [Set a password](getting-started/first-start.md#password) before others can reach CannonCommander.
2. Turn on [two-factor authentication](access/two-factor.md) for admins.
3. Reach it from outside only through a [reverse proxy](configuration/reverse-proxy.md) with https, or through a VPN.
4. Give people the [role and area](access/users.md) they need, not more.
5. Leave the [terminal](integrations/terminal.md) and [Unraid write access](configuration/unraid.md#write) off unless you need them.

## How it protects you {#how}

- **Sign-in.** A password is optional, but without one everyone who reaches the port is an admin. Once an account has a password, every visitor signs in. Wrong passwords slow down each name and lock out an address for 15 minutes, see [Wrong passwords](access/sign-in.md#limit).
- **The data folder is locked.** The database and `config.yaml` in `/config` cannot be opened through the file manager, not even by an admin or through a mapped share that contains `/config`. A remote that leads there is not mounted, and a link in a remote's folder does not open it either. The programs CannonCommander runs can be read but not changed. The same goes for system folders in the container such as `/usr`, which no new source or remote can open.
- **Remotes cannot start programs.** rclone options that run a command on the server, such as `ssh` or `bearer_token_command`, are refused on new and changed remotes, and an older remote that has one is marked **Starts a program**, see [Remote storage](remote-storage.md#programs). A remote on a folder of this server gets the same protection as the folder itself.
- **Users and rules.** Admins see everything. Everyone else stays inside their own area, and [access rules](access/rules.md) hide a folder or make it read only, in the interface, WebDAV, share links and API tokens alike. Disk shares are for admins only.
- **API tokens** can be read only. New tokens, passkeys and sign-in services need a recent sign-in or your password again, see [Password check on changes](access/sign-in.md#ask). An admin can see and revoke every user's sessions, tokens and passkeys, and block an account.
- **Unraid write access** is off until you turn it on, because the emhttpd socket controls the whole array.
- **The Docker socket** is not mapped unless you map it, because it controls every container. With it, admins can clear unused items into the [storeroom](configuration/unraid.md#storeroom) and connect [office servers](integrations/office.md#privacy) running next to CannonCommander, and the move, rename and delete windows name the containers that use a folder. An office server's JWT secret is copied only when an admin clicks **Connect**.
- **The terminal** is off until you turn it on, because it gives admins a shell with the rights of CannonCommander's user.
- **MCP keys** only read until you allow writing, which asks for your password again. The server keeps only a fingerprint of each key, and an admin can take writing away or revoke any key.

## Report a security problem {#report}

Please report it privately through [GitHub's security advisories](https://github.com/junkerderprovinz/cannoncommander/security/advisories/new), not in a public issue. I will get back to you as soon as I can.
