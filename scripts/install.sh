#!/usr/bin/env bash
# Baut Schreiber und richtet es für den angemeldeten Benutzer ein: Programm, Startmenü-Eintrag, "Öffnen mit" für .docx
# und .schreiber. Ohne sudo; alles liegt unter ~/.local. Mit --entfernen wird es wieder weggenommen.
set -euo pipefail
cd "$(dirname "$0")/.."

bin="$HOME/.local/bin/schreiber"
data="${XDG_DATA_HOME:-$HOME/.local/share}"
desktop="$data/applications/schreiber.desktop"
mime="$data/mime/packages/schreiber.xml"
icons="$data/icons/hicolor"

refresh() {
  command -v update-mime-database >/dev/null && update-mime-database "$data/mime" || true
  command -v update-desktop-database >/dev/null && update-desktop-database "$data/applications" || true
}

if [[ "${1:-}" == "--entfernen" ]]; then
  rm -f "$bin" "$desktop" "$mime" "$icons"/{32x32,48x48,64x64,128x128,256x256,512x512}/apps/schreiber.png
  refresh
  echo "Schreiber ist entfernt. Dokumente und Sicherungen bleiben."
  exit 0
fi

npm run tauri build -- --no-bundle

install -Dm755 src-tauri/target/release/schreiber "$bin"
install -Dm644 src-tauri/icons/32x32.png "$icons/32x32/apps/schreiber.png"
install -Dm644 src-tauri/icons/48x48.png "$icons/48x48/apps/schreiber.png"
install -Dm644 src-tauri/icons/64x64.png "$icons/64x64/apps/schreiber.png"
install -Dm644 src-tauri/icons/128x128.png "$icons/128x128/apps/schreiber.png"
install -Dm644 "src-tauri/icons/128x128@2x.png" "$icons/256x256/apps/schreiber.png"
install -Dm644 src-tauri/icons/icon.png "$icons/512x512/apps/schreiber.png"

install -d "$(dirname "$desktop")" "$(dirname "$mime")"
cat > "$mime" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<mime-info xmlns="http://www.freedesktop.org/standards/shared-mime-info">
  <mime-type type="application/x-schreiber">
    <comment>Schreiber-Dokument</comment>
    <glob pattern="*.schreiber"/>
  </mime-type>
</mime-info>
XML
cat > "$desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Schreiber
GenericName=Textverarbeitung
Comment=Dokumente schreiben und mit Word austauschen
Exec="$bin" %f
Icon=schreiber
Terminal=false
Categories=Office;WordProcessor;
MimeType=application/vnd.openxmlformats-officedocument.wordprocessingml.document;application/x-schreiber;
StartupWMClass=schreiber
DESKTOP
refresh
echo "Schreiber ist eingerichtet: im Startmenü unter „Schreiber“."
