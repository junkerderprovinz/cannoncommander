# Desktop app

CannonCommander also runs as an app on Windows, macOS and Linux, with the same interface in its own window, for the files on your computer.

## Install it {#install}

=== "Windows"

    1. Download the installer for [x64](https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/cannoncommander-windows-amd64-installer.exe) or [ARM](https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/cannoncommander-windows-arm64-installer.exe).
    2. Run it. The app is not signed by Microsoft, so Windows may warn you: click **More info**, then **Run anyway**.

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
    - The AppImage for [x64](https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/cannoncommander-linux-amd64.AppImage) or [ARM](https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/cannoncommander-linux-arm64.AppImage). It brings GTK and WebKitGTK along and runs on Ubuntu 22.04 and newer. Make it executable and start it from anywhere. Its helper programs go into a `modules` folder next to it.
    - A zip on the [releases page](https://github.com/junkerderprovinz/cannoncommander/releases/latest) that runs from any folder.

The installers, the Mac zip and the AppImages are also on [itch.io](https://junkerderprovinz.itch.io/cannoncommander).

## The first start {#first-start}

A welcome window asks once for one window or two:

![The welcome window at the first start: the CannonCommander logo and two cards, One window and Two windows, each with a small sketch of its layout.](assets/screenshots/desktop.png)

- **One window**: one folder across the full width, with the folder tree and shortcuts beside it.
- **Two windows**: two folders side by side.

Each comes with matching keys, which you can change under **Settings > Keyboard shortcuts**. **Help > Welcome window** shows the choice again.

## What is different from the server {#differences}

- The panels open in your home folder. [Folders](configuration/folders.md#desktop) explains which drives show up.
- There is no sign-in. The app's server listens on 127.0.0.1 only and answers only its own window, so the settings leave out the account, users, access rules and share links.
- Remote storage stays with the server.
- Deleting uses your system's trash.
- On Windows and Linux the [quick look](using/quick-look.md) opens in its own window, which you can move to another screen.
- Typing `cmd`, `terminal` or `powershell` into the path field opens your computer's terminal, see [Terminal](integrations/terminal.md#desktop).
- On Windows and Linux, **Make it the default file manager** under **Settings > General** opens folders from other programs in CannonCommander.

## Updates {#updates}

Once a day the app looks for a new release and installs it for the next start. It only takes a release that carries CannonCommander's signature, and it checks the download against the signed checksums. **Settings > Info** then offers a restart. An AppImage replaces its own file. On Windows, a copy installed for all users is updated by a scheduled task, so no administrator prompt comes up.

**Update automatically** under **Settings > Info** turns this off, and **Check for updates** next to it still works. The Flatpak updates through `flatpak update` or your software centre.

Once a new version is out, **Update now** there installs it right away, even with **Update automatically** off, and **Restart now** starts it. The copy installed for all users on Windows hands this to the scheduled task as well.

## Helper programs {#helpers}

The app brings ffmpeg for thumbnails and videos, 7-Zip for 7z archives, MuPDF for PDF pages and Ghostscript for EPS and PostScript files. The Flatpak has its own Ghostscript built in. On Windows and Linux the installer downloads the helpers separately and every update renews them. On a Mac they sit inside the app. If one goes missing, **Settings > Info** fetches it again.

To pack RAR archives the app uses WinRAR, or `rar` on Linux, if installed. The Windows build shows no thumbnails for PDF files.

## Where it keeps its data {#data}

The configuration, the database, the log `cannoncommander.log` and the update log `update.log` live in a `CannonCommander` folder:

| System | Folder |
|---|---|
| Windows | `%APPDATA%\CannonCommander` |
| macOS | `~/Library/Application Support/CannonCommander` |
| Linux | `~/.config/CannonCommander` |
| Flatpak | `~/.var/app/io.github.junkerderprovinz.cannoncommander/config/CannonCommander` |

The scheduled task on Windows logs to `%ProgramData%\CannonCommander\update.log`. Set the environment variable `CC_DATA` to another folder and the app keeps everything there, running beside the usual copy.
