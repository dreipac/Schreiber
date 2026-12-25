# Schreiber

Textverarbeitung für Linux im Design des Wissenszentrums. Sie sieht aus wie Word, kann nur das, was gebraucht wird, und exportiert `.docx`-Dateien, die in Word gleich aussehen.

**Stack:** Tauri 2 (Rust) · React 19 · TypeScript · Vite (später TipTap für den Editor)

## Stand

Phase 0 (Grundgerüst): Fenster mit eigener Titelleiste, Farbschema hell und dunkel, leere A4-Seite. Der Plan steht in [docs/PLAN.md](docs/PLAN.md).

## Voraussetzungen (Arch Linux)

```bash
sudo pacman -S --needed nodejs npm rustup webkit2gtk-4.1 gtk3 libsoup3 base-devel librsvg openssl xdotool
rustup default stable
```

Für den späteren Vergleichstest (Phase 2) kommen `libreoffice-fresh`, `ttf-carlito` und `ttf-liberation` dazu.

## Entwickeln

```bash
npm install
npm run tauri dev      # App mit Hot Reload
npm run dev            # nur das Frontend im Browser
npm run build          # TypeScript prüfen und Frontend bauen
```

## Aufbau

| Pfad | Inhalt |
|---|---|
| `src/styles/` | Design-Tokens, Grundregeln und Buttons, aus dem Wissenszentrum übernommen |
| `src/components/ui/` | Gemeinsame Bausteine (Button, Logo, später Modal, Select, Menü) |
| `src/components/layout/` | Titelleiste mit Fenstersteuerung |
| `src-tauri/` | Rust-Teil: Fenster, später Dateien öffnen und speichern |
| `branding/` | Logo als SVG und PNG |
