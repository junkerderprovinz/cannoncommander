"""The download buttons the README shows, read by gen_download_buttons.py.

Each entry names a button the generator knows and where it leads. The rows,
their order, the colours and the words are the generator's, the same in every
repository.
"""

REPO = "cannoncommander"
RELEASE = "https://github.com/junkerderprovinz/cannoncommander/releases/latest/download/"

BUTTONS = {
    # The desktop app comes with every release from the first one on, under
    # these names without the version (.github/workflows/release.yml).
    "windows": RELEASE + "cannoncommander-windows-amd64-installer.exe",
    "windows-arm": RELEASE + "cannoncommander-windows-arm64-installer.exe",
    "macos": RELEASE + "cannoncommander-macos-universal.zip",
    "linux": RELEASE + "cannoncommander-linux-amd64-installer",
    "linux-arm": RELEASE + "cannoncommander-linux-arm64-installer",
    "flatpak": RELEASE + "cannoncommander-linux-amd64.flatpak",
    "flatpak-arm": RELEASE + "cannoncommander-linux-arm64.flatpak",
    "appimage": RELEASE + "cannoncommander-linux-amd64.AppImage",
    "appimage-arm": RELEASE + "cannoncommander-linux-arm64.AppImage",
    "unraid": "https://ca.unraid.net/apps?q=cannoncommander",
    "mos": "https://mos-official.net/apps.html?search=CannonCommander",
    "zimaos": "https://github.com/junkerderprovinz/zimaos-apps#cannoncommander",
    "umbrel": "https://github.com/junkerderprovinz/umbrel-apps#install",
    "truenas-yaml": "https://github.com/junkerderprovinz/truenas-apps#cannoncommander",
    "compose": "https://raw.githubusercontent.com/junkerderprovinz/cannoncommander/main/compose.yaml",
    "proxmox": "#proxmox-ve",
    "synology": "#synology",
    "qnap": "#qnap",
    "ugreen": "#ugreen",
    # A release's "Source code (zip)" is the whole repository at that tag, and
    # GitHub gives the newest one no fixed address, so this leads to the release
    # that lists it.
    "source": "https://github.com/junkerderprovinz/cannoncommander/releases/latest",
    "docs": "https://junkerderprovinz.github.io/cannoncommander/",
}
