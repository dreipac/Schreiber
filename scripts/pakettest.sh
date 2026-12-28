#!/usr/bin/env bash
# Läuft in einem frischen Container (.github/workflows/pakettest.yml): installiert das Paket aus dem Release, startet
# Schreiber auf einem unsichtbaren Bildschirm, öffnet eine Word-Datei, tippt, speichert und macht Bildschirmfotos.
# Alles liegt in /test. Ob das Gespeicherte stimmt, prüft der Workflow danach.
set -euo pipefail
cd /test
export DEBIAN_FRONTEND=noninteractive LANG=C.UTF-8 LC_ALL=C.UTF-8

# Zuerst nur das Paket: So zeigt sich, ob seine Abhängigkeiten reichen
if command -v pacman >/dev/null; then
  pacman -Syu --noconfirm >/dev/null
  pacman -U --noconfirm ./schreiber-[0-9]*.pkg.tar.zst
else
  apt-get update -qq
  apt-get install -y -qq --no-install-recommends ./Schreiber_*.deb >/dev/null
fi
bin=$(command -v schreiber)
echo "== Programm: $bin"
if ldd "$bin" | grep "not found"; then
  echo "FEHLER: Bibliotheken fehlen"
  exit 1
fi

# Erst jetzt die Werkzeuge für den Test
if command -v pacman >/dev/null; then
  pacman -S --noconfirm --needed xorg-server-xvfb xdotool imagemagick desktop-file-utils dbus >/dev/null
else
  apt-get install -y -qq --no-install-recommends xvfb xauth xdotool imagemagick desktop-file-utils dbus >/dev/null
fi
echo "== Startmenü-Eintrag"
entry=$(grep -li '^Name=Schreiber' /usr/share/applications/*.desktop | head -1)
echo "$entry"
grep -E '^(Name|Exec|Icon|Categories|MimeType)=' "$entry"
desktop-file-validate "$entry" || true

Xvfb :99 -screen 0 1400x900x24 >/dev/null 2>&1 &
export DISPLAY=:99
sleep 2
# Ohne Grafikkarte bliebe das Fenster sonst leer
export WEBKIT_DISABLE_DMABUF_RENDERER=1 WEBKIT_DISABLE_COMPOSITING_MODE=1
dbus-run-session -- "$bin" /test/brief.docx >app.log 2>&1 &
app=$!
shot() { import -window root "$1.png"; }
alive() {
  if ! kill -0 "$app" 2>/dev/null; then
    echo "FEHLER: Schreiber läuft nicht mehr"
    cat app.log
    exit 1
  fi
}
sleep 20
alive
shot 1-geoeffnet
window=$(xdotool search --onlyvisible --class schreiber | head -1)
eval "$(xdotool getwindowgeometry --shell "$window")"
echo "== Fenster: ${WIDTH}x${HEIGHT}"
# In die Seite klicken, ans Ende springen, tippen, speichern
xdotool mousemove $((X + WIDTH / 2)) $((Y + HEIGHT * 6 / 10)) click 1
sleep 1
xdotool key ctrl+End
xdotool type --delay 80 " Getippt im Test."
sleep 2
shot 2-getippt
xdotool key ctrl+s
sleep 5
shot 3-gespeichert
xdotool key ctrl+p
sleep 6
shot 4-drucken
alive
echo "== Meldungen des Programms"
cat app.log
