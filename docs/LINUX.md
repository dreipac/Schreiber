# Schreiber unter Linux installieren

Jedes Release auf GitHub (*Releases*) hat Pakete für die gängigen Systeme. Schreiber läuft auf x86_64 und braucht **WebKitGTK 4.1** (`webkit2gtk-4.1`): Ubuntu 22.04 und neuer, Debian 12 und neuer, Fedora, openSUSE und Arch haben es.

## Debian, Ubuntu, Linux Mint, Pop!_OS

```bash
sudo apt install ./Schreiber_0.2.0_amd64.deb
```

`apt` holt die nötigen Bibliotheken von selbst. Danach steht Schreiber im Startmenü. Entfernen: `sudo apt remove schreiber`.

## Arch Linux, Manjaro, EndeavourOS

```bash
sudo pacman -U schreiber-0.2.0-1-x86_64.pkg.tar.zst
```

Selbst bauen aus dem Quelltext (aktuellster Stand von `main` oder einem Tag):

```bash
git clone https://github.com/dreipac/Schreiber.git && cd Schreiber/packaging/arch
SCHREIBER_SRC="$(git rev-parse --show-toplevel)" makepkg -si
```

Nötig dafür: `base-devel nodejs npm rust` (und zur Laufzeit `webkit2gtk-4.1 gtk3 hunspell`). Entfernen: `sudo pacman -R schreiber`.

## Fedora, openSUSE

```bash
sudo dnf install ./Schreiber-0.2.0-1.x86_64.rpm      # Fedora
sudo zypper install ./Schreiber-0.2.0-1.x86_64.rpm   # openSUSE
```

## Jede andere Distribution: AppImage

```bash
chmod +x Schreiber_0.2.0_amd64.AppImage
./Schreiber_0.2.0_amd64.AppImage
```

Ein AppImage braucht keine Installation und keine Rechte. Auf neueren Distributionen mit Wayland und neuen Grafiktreibern können Fenster darin leer bleiben; dann hilft `WEBKIT_DISABLE_DMABUF_RENDERER=1 ./Schreiber_….AppImage` oder besser das Paket der eigenen Distribution.

## Aus dem Quelltext (jede Distribution)

```bash
./scripts/install.sh            # baut und richtet für den angemeldeten Benutzer ein (unter ~/.local, ohne sudo)
./scripts/install.sh --entfernen
```

Dafür: Node.js (LTS), Rust (mindestens 1.89) und die Entwicklungsbibliotheken von WebKitGTK:

| System | Pakete |
|---|---|
| Debian/Ubuntu | `build-essential curl file libwebkit2gtk-4.1-dev libgtk-3-dev libsoup-3.0-dev librsvg2-dev libssl-dev libxdo-dev patchelf` |
| Arch | `base-devel webkit2gtk-4.1 gtk3 nodejs npm rust` |
| Fedora | `webkit2gtk4.1-devel gtk3-devel libsoup3-devel librsvg2-devel openssl-devel libxdo-devel patchelf` |

## Dateien öffnen

`.schreiber`-Dateien öffnen sich mit Schreiber. Für `.docx` bietet Schreiber sich unter „Öffnen mit“ an, ohne Word-Dateien an sich zu binden; wer sie standardmäßig in Schreiber öffnen will, wählt es im Dateimanager als Standardprogramm.

## Wo Schreiber seine Daten ablegt

`~/.local/share/com.armin.schreiber/`: Sicherungen der Originale (`backups/`) und die automatische Sicherung ungespeicherter Arbeit (`recovery/`). Beim Entfernen des Programms bleiben sie stehen.
