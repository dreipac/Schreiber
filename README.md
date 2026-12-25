# Schreiber

Textverarbeitung für Linux im Design des Wissenszentrums. Sie sieht aus wie Word, kann nur das, was gebraucht wird, und exportiert `.docx`-Dateien, die in Word gleich aussehen.

**Stack:** Tauri 2 (Rust) · React 19 · TypeScript · Vite · TipTap (Editor)

## Stand

Phase 1 (Schreiben) ist gebaut: A4-Seiten mit echten Umbrüchen, Menüband mit Start und Layout, Absatzformate (Standard, Überschrift 1 bis 3), fett, kursiv, unterstrichen, Schriftart und -größe, Listen mit Ebenen, Ausrichtung, Rückgängig und Wiederholen, Seitenränder (Normal, Schmal, Mäßig, Breit), Statusleiste mit Seite und Wörtern. Der Plan steht in [docs/PLAN.md](docs/PLAN.md).

Noch nicht dabei: Speichern und Öffnen, Export als `.docx` (Phase 2), Tabellen, Bilder, Kopf- und Fußzeile (Phase 3), Zoom, Textfarbe, Links.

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
npm test               # Tests der Umbruch-Rechnung
```

Im Entwicklungsmodus gibt es in der Browser-Konsole Prüfhelfer: `__fill(24)` und `__fillMixed(40)` füllen das Dokument, `__verify()` zeigt je Seitenumbruch die Abweichung der ersten Zeile in px, `__overflow()` sucht Text in Rand oder Lücke.

## Aufbau

| Pfad | Inhalt |
|---|---|
| `src/styles/` | Design-Tokens, Grundregeln und Buttons, aus dem Wissenszentrum übernommen |
| `src/components/ui/` | Gemeinsame Bausteine (Button, Logo, später Modal, Select, Menü) |
| `src/components/layout/` | Titelleiste mit Fenstersteuerung |
| `src/components/ribbon/` | Menüband (Start, Layout) und Formatvorlagen |
| `src/components/statusbar/` | Statusleiste |
| `src/editor/` | Editor (TipTap), Seitenmodell, Schriften, Umbruch-Rechnung |
| `src/assets/fonts/` | Mitgelieferte Schriften (Carlito, Arimo, Tinos, Cousine, Caladea, OFL) |
| `src-tauri/` | Rust-Teil: Fenster, später Dateien öffnen und speichern |
| `branding/` | Logo als SVG und PNG |
