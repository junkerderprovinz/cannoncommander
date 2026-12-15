# Share links

Send someone a link to a file or a folder. They open it in their browser without an account.

## Share a file or folder {#share}

1. Put the cursor on the file or folder.
2. Choose **File > Share**, or **Share** in the context menu.
3. Set what you need:
    - **Address**: write the end yourself, such as `holiday-2026`, or roll a new one with the dice.
    - **Message to visitors**: a greeting shown above the files.
    - **Valid**: 1 day, 7 days, 30 days or no end.
    - **Download limit**: after this many downloads the link stops working.
    - **With a password**: asked before the files show. Any length works, and under 12 characters the field tells you it is short.
    - **Note when opened**: you get a note here and in Unraid when someone opens it.
    - **Allow uploads** (folders only): visitors can put files in, but not see or delete what is there.
4. Click **Create link** and copy it, or show its QR code.

![The share window for a holiday photo: the address, a message to visitors, valid for 7 days, no download limit, and switches for a password and a note when opened.](../assets/screenshots/share.png)

## Share through a provider {#providers}

A link can also come from a provider instead of from CannonCommander itself. Then the visitor does not need to reach your server.

1. Under **Settings > Integrations > Share through**, click **Connect a provider** and pick one: CastleParcel, Gokapi, Zipline or Nextcloud, or a cloud such as Google Drive, Dropbox, OneDrive, pCloud, MEGA or Box through one of your [remotes](../remote-storage.md).
2. Fill in what its window asks for, such as the address and a token, and click **Connect**.
3. When you share, pick the provider at the top of the share window. **Make default** on a provider puts new links through it first.

The files go to the provider as a copy. CastleParcel gets them encrypted, and only the link knows the key. A cloud keeps them in the folder `CannonCommander/Geteilt`. Some providers know no expiry date, download limit or password, and the share window says which. Links made through a provider stay there when you disconnect it.

## Share files from several folders {#collection}

1. Mark files, in as many folders or search results as you like, and pick **Into the collection** in the context menu, which shows it after a right click with ++shift++.
2. Choose **File > Collection** to see what is in it.
3. **Share together** makes one link. The visitor sees one folder with all the files side by side. The files stay where they are.

## Manage your links {#manage}

**Go > Shares** or **Settings > Shares** lists every link with its views, expiry and limits. Copy, extend or revoke a link there.

![Settings, Shares: a folder link with 14 days left, a password and 14 views, and an expired link to a PDF.](../assets/screenshots/settings-shares.png)

Share links point to the address CannonCommander is reached at. Behind a reverse proxy, set `externalUrl`, see [Reverse proxy](../configuration/reverse-proxy.md).

The desktop app has no share links, since they would point at your own computer.
