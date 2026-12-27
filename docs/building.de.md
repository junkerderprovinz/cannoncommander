# Aus dem Quellcode bauen

Du brauchst Go (die Version steht in `backend/go.mod`), Node.js 24 mit npm und für das Image Docker.

## Das Container-Image {#image}

```sh
git clone https://github.com/junkerderprovinz/cannoncommander.git
cd cannoncommander
docker build -t cannoncommander -f _docker/Dockerfile .
```

Das baut dasselbe Image, das auch die Releases nutzen, mit ffmpeg, MuPDF, Ghostscript, rclone und 7-Zip darin.

## Am Code arbeiten {#dev}

| Befehl | Macht |
|---|---|
| `make setup` | Installiert die Werkzeuge |
| `make run` | Startet den Server mit einer Testkonfiguration |
| `npm run dev:fixture` in `frontend/` | Lässt die Oberfläche mit ausgedachten Dateien laufen, ohne Server |

[CONTRIBUTING.md](https://github.com/junkerderprovinz/cannoncommander/blob/main/CONTRIBUTING.md) erklärt den Aufbau und die Prüfungen.

Die Oberfläche mit den ausgedachten Dateien ist das, was jedes Bild auf dieser Seite zeigt. `node scripts/docs_screenshots.mjs` nimmt sie neu auf, nach `npm ci` in `frontend/` und `prototype/`.

## Die Desktop-App {#desktop}

Die Desktop-App wird auf dem System gebaut, für das sie gedacht ist:

```sh
node scripts/desktop.mjs
```

- `--installer` baut unter Windows und Linux zusätzlich den Installer.
- `--appimage` baut unter Linux das AppImage.
- `--arch arm64` baut unter Windows für ARM.

Dafür brauchst du die Wails-CLI `wails3` in der Version, die `desktop/go.mod` nennt. Windows braucht sonst nichts. Ein Mac braucht die Xcode-Werkzeuge, Linux gcc mit den Headern von GTK 3 und WebKitGTK 4.1.

Jeder Build bringt Ghostscript 10.08.0 mit. Windows nimmt den Build von Artifex selbst. Für Linux und macOS legt `desktop/modules/sources.json` das Quell-Tarball von [ghostpdl-downloads](https://github.com/ArtifexSoftware/ghostpdl-downloads/releases/tag/gs10080) samt Prüfsumme fest, und der Build kompiliert daraus ein schlankes `gs` mit Schriften. Das Flatpak-Manifest baut dasselbe Tarball.

## Diese Seite {#docs}

```sh
pip install -r docs-requirements.txt
mkdocs serve
```

Dann öffne `http://127.0.0.1:8000`. Die Seiten liegen in `docs/`.
