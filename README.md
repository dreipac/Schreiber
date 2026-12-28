# Schreiber

Textverarbeitung für Linux im Design des Wissenszentrums. Sie sieht aus wie Word, kann nur das, was gebraucht wird, und exportiert `.docx`-Dateien, die in Word gleich aussehen.

**Stack:** Tauri 2 (Rust) · React 19 · TypeScript · Vite · TipTap (Editor)

## Stand

Phase 1 (Schreiben), Phase 2 (Speichern und Export) und Phase 3 (Tabellen, Bilder, Kopf- und Fußzeile) sind gebaut.

Phase 1: A4-Seiten mit echten Umbrüchen, Menüband mit Start und Layout, Absatzformate (Standard, Überschrift 1 bis 3), fett, kursiv, unterstrichen, Schriftart und -größe, Listen mit Ebenen, Ausrichtung, Rückgängig und Wiederholen, Seitenränder, Statusleiste mit Seite und Wörtern. Der Plan steht in [docs/PLAN.md](docs/PLAN.md).

Phase 2: „Datei“ öffnet wie in Word eine eigene Ansicht über Menüband und Seite (Seitenleiste links, Optionen unten) mit Neu, Öffnen, Speichern, Speichern unter (Strg+N, O, S, Umschalt+S) und Export. Gespeichert wird als Word-Dokument (`.docx`); das eigene Format `.schreiber` (JSON mit Dokument und Seiteneinrichtung) gibt es unter „Speichern unter“. Die Titelleiste zeigt, ob alles gespeichert ist; beim Verwerfen und beim Schließen fragt die App nach. Der Export baut Word-Dateien direkt aus dem Dokument (echte Überschriften und Listen, Papier und Ränder in Twips).

**Damit nichts verloren geht:**

- Eine geöffnete Word-Datei bleibt eine Word-Datei: Strg+S schreibt in sie zurück. Vor dem ersten Überschreiben wird das Original nach `~/.local/share/com.armin.schreiber/backups/` kopiert (diese Kopien löscht die App nicht).
- Ging beim Öffnen etwas verloren (die App meldet, was), schlägt Speichern eine Kopie „Name (bearbeitet).docx“ vor. Wer das Original wählt, wird noch einmal gefragt.
- Ungespeicherte Arbeit wird alle 10 Sekunden und beim Verlassen des Fensters nebenher gesichert (`…/recovery/`). Nach einem Absturz bietet die App sie beim nächsten Start an. Die Datei selbst ändert erst „Speichern“.
- Öffnen zeigt die zehn zuletzt verwendeten Dokumente.

Phase 3: Tabellen (Reiter „Einfügen“ mit Größenraster, Reiter „Tabelle“ für Zeilen, Spalten, Verbinden und Teilen von Zellen, Rahmen und Schattierung, Spalten und Zeilen ziehen, Zellgröße, Ausrichtung und Abstände, Verschieben am Griff links oben, Seitenumbruch zwischen Zeilen), Bilder (Dialog, Einfügen/Ziehen, Größe, Ausrichtung, Alternativtext, Zuschneiden, Rechtsklick-Menü), Formen (Einfügen → Formen) und Kopf-/Fußzeile mit Seitenzahl und Seitenanzahl (Doppelklick in den Seitenrand). Alles wird nach Word exportiert.

Danach: Rechtsklick auf eine Formatvorlage ändert Schrift, Größe, Auszeichnung und Farbe (gilt im Editor und im Word-Export), und der Reiter „Referenzen“ erzeugt ein Inhaltsverzeichnis aus den Überschriften mit Seitenzahlen (in Word ein echtes `TOC`-Feld). Ein Klick auf das Verzeichnis öffnet den Reiter „Inhaltsverzeichnis“ (aktualisieren, Ebenen, Seitenzahlen, Füllzeichen, entfernen).

Seitenumbruch: Einfügen → Seitenumbruch oder Strg+Eingabe; die Ansicht rollt zur neuen Seite.

Phase 4: Strg+O öffnet auch Word-Dateien (`.docx`) und liest Text, Überschriften, Listen, Tabellen, Bilder, Seite, Kopf- und Fußzeile und Formatvorlagen ein; was der Editor nicht kennt (z. B. Fußnoten, Kommentare), meldet er nach dem Öffnen und lässt das Original unverändert.

Unter Start gibt es außerdem Durchgestrichen, Hoch- und Tiefgestellt (Strg++ und Strg+#), den Textmarker und die Textfarbe. Zoom: 50 bis 200 % (Statusleiste oder Strg + Mausrad).

Aus Word kommen auch eigene Abstände und Einzüge einzelner Absätze, Bilder in Tabellen, Tabellen ohne Rahmen, „Erste Seite anders“ (auch im Reiter „Kopf- und Fußzeile“ schaltbar) und verankerte Formen und Linien.

Links: Einfügen → Link oder Strg+K; ausgeschriebene Web- und E-Mail-Adressen werden beim Tippen von selbst zum Link. Strg+Klick öffnet ihn.

Logos: Beim Bearbeiten von Kopf- oder Fußzeile über „Bild“, die Breite stellt man im selben Reiter ein.

Papier: Unter Layout wählt man Format (A4, A5, A3, Letter, Legal), Hoch- oder Querformat und die Seitenränder (Vorgabe oder eigene Werte in cm).

Suchen und Ersetzen: Strg+F und Strg+H (oder das Suchfeld in der Titelleiste), mit Groß/klein, ganzem Wort und „Alle ersetzen“.

Drucken (Strg+P) und PDF (Datei → Exportieren): je Seite ein Blatt in Papiergröße, so wie der Editor sie zeigt, mit Text als Text.

Rechtschreibung: Falsche Wörter werden beim Schreiben unterstrichen, Vorschläge gibt es mit Rechtsklick. Die Wörterbücher für Deutsch (Schweiz) und Englisch bringt Schreiber mit (`src-tauri/dictionaries/`, mit ihren Lizenzen). Die WebView prüft Text erst, wenn die Schreibmarke dort war: In einem gerade geöffneten Dokument erscheinen die Striche nach und nach.

Noch nicht dabei: Textfelder, Diagramme, Gleichungen, Fußnoten, Kommentare, Verweise auf Stellen im Dokument.

## Installieren

Fertige Pakete stehen bei jedem Release auf GitHub unter „Releases“: Setup für Windows, `.deb` für Debian und Ubuntu, `.rpm` für Fedora, Paket für Arch Linux und AppImage für alle anderen. Einzelheiten und Befehle: [docs/LINUX.md](docs/LINUX.md) und [docs/WINDOWS.md](docs/WINDOWS.md). Wie ein Release entsteht: [docs/RELEASE.md](docs/RELEASE.md) (`npm run release minor`).

Aus dem Quelltext, für den angemeldeten Benutzer unter Linux:

```bash
./scripts/install.sh
```

Baut das Programm und richtet es für den angemeldeten Benutzer ein: Startmenü-Eintrag und „Öffnen mit“ für `.docx` und `.schreiber`. Wer Word-Dateien per Doppelklick in Schreiber öffnen will, wählt es im Dateimanager als Standardprogramm. Nach Änderungen am Code noch einmal ausführen; `./scripts/install.sh --entfernen` nimmt es wieder weg.

Windows: Bauen und Testen: [docs/WINDOWS.md](docs/WINDOWS.md).

## Voraussetzungen (Arch Linux)

```bash
sudo pacman -S --needed nodejs npm rustup webkit2gtk-4.1 gtk3 libsoup3 base-devel librsvg openssl xdotool
rustup default stable
```

Für den Vergleichstest mit LibreOffice (siehe unten) kommen `libreoffice-fresh`, `ttf-carlito`, `ttf-liberation`, `ttf-caladea` und `poppler` dazu.

## Entwickeln

```bash
npm install
npm run tauri dev      # App mit Hot Reload
npm run dev            # nur das Frontend im Browser
npm run build          # TypeScript prüfen und Frontend bauen
npm test               # Tests der Umbruch-Rechnung
```

### Vergleichstest mit LibreOffice

`tests/compare/run.sh` baut aus `tests/compare/fixture.json` eine `.docx`, lässt LibreOffice ein PDF daraus machen und vergleicht Seite für Seite und Zeile für Zeile mit dem Editor (Zeilen aus `__compareLines()` im Entwicklungsmodus). Gleiche Zeilenumbrüche heißen: Schriften und Abstände stimmen. Beispiel für das Ergebnis: 4 Seiten in beiden, 148 von 160 Zeilen mit demselben Umbruch (der Rest sind Grenzfälle auf Zehntel-Pixel). LibreOffice ist nicht Word, aber mit den metrikgleichen Schriften die beste Näherung, die es unter Linux gibt.

Im Entwicklungsmodus gibt es in der Browser-Konsole Prüfhelfer: `__fill(24)` und `__fillMixed(40)` füllen das Dokument, `__verify()` zeigt je Seitenumbruch die Abweichung der ersten Zeile in px, `__overflow()` sucht Text in Rand oder Lücke.

## Aufbau

| Pfad | Inhalt |
|---|---|
| `src/styles/` | Design-Tokens, Grundregeln und Buttons, aus dem Wissenszentrum übernommen |
| `src/components/ui/` | Gemeinsame Bausteine (Button, Logo, später Modal, Select, Menü) |
| `src/components/layout/` | Titelleiste mit Fenstersteuerung |
| `src/components/ribbon/` | Menüband (Start, Layout) und Formatvorlagen |
| `src/components/statusbar/` | Statusleiste |
| `src/components/backstage/` | Datei-Ansicht mit Seitenleiste |
| `src/document/` | Dateiformat `.schreiber`, Öffnen und Speichern, automatisches Sichern, zuletzt verwendet, Zustand des geöffneten Dokuments |
| `src/export/` | Export nach `.docx` |
| `src/import/` | Import von `.docx` (XML-Leser und Umwandlung in das Dokument des Editors) |
| `tests/compare/` | Vergleichstest Editor gegen LibreOffice |
| `src/editor/` | Editor (TipTap), Seitenmodell, Schriften, Umbruch-Rechnung |
| `src/assets/fonts/` | Mitgelieferte Schriften (Carlito, Arimo, Tinos, Cousine, Caladea, Inter, Eudoxus Sans, OFL) |
| `src-tauri/` | Rust-Teil: Fenster, Dateien lesen und schreiben, Sicherungen |
| `branding/` | Logo: Vorlage (`logo-original.png`) und beschnitten (`logo-1024.png`); daraus entstehen die Symbole mit `npx tauri icon` |
