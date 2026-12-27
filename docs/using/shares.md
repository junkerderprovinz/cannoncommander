# Share links

A share link opens a file or folder in any browser, without an account.

## Share a file or folder {#share}

1. Put the cursor on the file or folder and choose **File > Share**, or **Share** in the context menu.
2. Set what you need:
    - **Address**: type the end yourself, such as `holiday-2026`, or roll a new one with the dice.
    - **Message to visitors**: a greeting shown above the files.
    - **Valid**: 1 day, 7 days, 30 days or no end.
    - **Download limit**: after this many downloads the link stops working.
    - **With a password**: asked before the files show. Any length works, but under 12 characters the field warns that it is short.
    - **Note when opened**: you get a notification here and in Unraid when someone opens it.
    - **Allow uploads** (folders only): visitors can add files, but not see or delete what is there.
3. Click **Create link** and copy it, or show its QR code.

![The share window for a holiday photo: the address, a message to visitors, valid for 7 days, no download limit, and switches for a password and a note when opened.](../assets/screenshots/share.png)

## Share through a provider {#providers}

A provider can host the link instead, so visitors do not need to reach your server.

1. Under **Settings > Integrations > Share through**, click **Connect a provider** and pick one: CastleParcel, Gokapi, Zipline or Nextcloud, a cloud such as Google Drive, Dropbox, OneDrive, pCloud, MEGA or Box through one of your [remotes](../remote-storage.md), or any other remote whose provider hands out public links.
2. Fill in what its window asks for, such as the address and a token, and click **Connect**.
3. When you share, pick the provider at the top of the share window. **Make default** puts new links through it first.

The provider gets a copy of the files. CastleParcel gets them encrypted, and only the link knows the key. A cloud keeps them in `CannonCommander/Shared`. Some providers have no expiry date, download limit or password, and the share window says which. Links stay with the provider when you disconnect it.

## Share files from several folders {#collection}

1. Mark files in any folders or search results and pick **Into the collection** from the File menu, or from the context menu after a right click with ++shift++.
2. **File > Collection**, or **Collection** in the sidebar, shows what is in it.
3. **Share together** makes one link that shows all the files in one folder. The files stay where they are.

## Manage your links {#manage}

**Go > Shares** or **Settings > Shares** lists every link with its views, expiry and limits, to copy, extend or revoke it. Revoking a CastleParcel link takes it down at CastleParcel too.

![Settings, Shares: the folder Holiday with 25 days left, a password and 14 views, a PDF with 6 days left and at most 5 downloads, and the WebDAV switch below.](../assets/screenshots/settings-shares.png)

Behind a reverse proxy, set `externalUrl` so links point to the right address, see [Reverse proxy](../configuration/reverse-proxy.md).

The desktop app has no share links, since they would point at your own computer.
