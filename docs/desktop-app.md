# Desktop app

CannonCommander also runs as a program on Windows, macOS and Linux, with the same interface in a window of its own, for the files on your own computer.

## Install it {#install}

=== "Windows"

    1. Download the installer for [x64](https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/cannoncommander-windows-amd64-installer.exe) or [ARM](https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/cannoncommander-windows-arm64-installer.exe).
    2. Run it. The app is not signed by Microsoft, so Windows may ask whether you trust it: click **More info**, then **Run anyway**.

=== "macOS"

    1. Download the [universal zip](https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/cannoncommander-macos-universal.zip) and unzip it.
    2. Move CannonCommander into **Applications**.
    3. The app is not signed by Apple. At the first start, right click it and choose **Open**.

=== "Linux"

    - The installer for [x64](https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/cannoncommander-linux-amd64-installer) or [ARM](https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/cannoncommander-linux-arm64-installer). Make it executable and run it.
    - The Flatpak from the [Flatpak repository](https://junkerderprovinz.github.io/flatpak/). Add it once, and new versions come through `flatpak update` or your software centre like your other Flatpaks:

        ```sh
        flatpak remote-add --user --if-not-exists junkerderprovinz https://junkerderprovinz.github.io/flatpak/junkerderprovinz.flatpakrepo
        flatpak install junkerderprovinz io.github.junkerderprovinz.cannoncommander
        ```

        For a computer that should not add the repository, each release also carries the Flatpak file for [x64](https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/cannoncommander-linux-amd64.flatpak) or [ARM](https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/cannoncommander-linux-arm64.flatpak).
    - The AppImage for [x64](https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/cannoncommander-linux-amd64.AppImage) or [ARM](https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/cannoncommander-linux-arm64.AppImage). It brings GTK and WebKitGTK along and starts on Ubuntu 22.04 and anything newer. Make it executable and start it from wherever you keep it. Its helper programs go into a `modules` folder next to it.
    - A zip on the [releases page](https://github.com/junkerderprovinz/cannoncommander/releases/latest) that runs from any folder.

## The first start {#first-start}

A welcome window asks once whether you want one window or two:

![The welcome window at the first start: the CannonCommander logo and two cards, One window and Two windows, each with a small sketch of its layout.](assets/screenshots/desktop.png)

- **One window**: one folder across the full width, with the folder tree and shortcuts beside it.
- **Two windows**: two folders side by side.

Each brings the keys that go with it, which you can change any time under **Settings > Keyboard shortcuts**. **Help > Welcome window** shows the choice again.

## What is different from the server {#differences}

- The panels open in your home folder. Which drives show up is explained under [Folders](configuration/folders.md#desktop).
- There is no sign-in. The app's server listens on 127.0.0.1 only and answers its own window and nothing else on the computer.
- So the settings leave out the account, users, access rules and share links.
- Remote storage stays with the server.
- Deleting uses your system's trash.
- Typing `cmd`, `terminal` or `powershell` into the path field opens your computer's terminal, see [Terminal](integrations/terminal.md#desktop).
- On Windows and Linux it can become the default file manager, so folders from other programs open in it.

## Updates {#updates}

Once a day the app looks for a new release, checks the download against the release's checksums and puts it in place for the next start. An AppImage replaces its own file. The switch **Update automatically** under **Settings > Info** turns this off, and **Check for updates** next to it still looks whenever you press it.

## Helper programs {#helpers}

The app brings ffmpeg for thumbnails and videos, 7-Zip for 7z archives, MuPDF for PDF pages and Ghostscript for EPS and PostScript files. The Flatpak has its own Ghostscript built in. On Windows and Linux the helper programs come as a download of their own, which the installer fetches and every update renews. A Mac has them inside the app. If one goes missing, **Settings > Info** fetches it again.

To pack RAR archives the app uses WinRAR, or `rar` on Linux, when it is installed. The Windows build does not show PDF thumbnails yet.

## Where it keeps its data {#data}

The configuration, the database and the log live in a `CannonCommander` folder:

| System | Folder |
|---|---|
| Windows | `%APPDATA%\CannonCommander` |
| macOS | `~/Library/Application Support/CannonCommander` |
| Linux | `~/.config/CannonCommander` |
