# Schreiber

Schreiber ist eine kostenlose Textverarbeitung für Linux und Windows. Sie fühlt sich an wie Word: Menüband oben, echte A4-Seiten in der Mitte, Formatvorlagen, Tabellen, Fußnoten, Inhaltsverzeichnis. Gespeichert wird als Word-Dokument (`.docx`), damit du Dateien ganz normal mit Kolleginnen und Kollegen austauschen kannst.

Schriften und Wörterbücher sind dabei, ein Konto braucht es nicht, und deine Dokumente bleiben auf deinem Rechner.

**[Aktuelle Version herunterladen](https://github.com/dreipac/Schreiber/releases/latest)**

![Schreiber mit einem geöffneten Dokument](docs/screenshots/start.png)

## Inhalt

- [Installieren](#installieren)
- [Alle Funktionen](#alle-funktionen)
- [Tastenkürzel](#tastenkürzel)
- [Was Schreiber nicht kann](#was-schreiber-nicht-kann)
- [Für Entwickler](#für-entwickler)
- [Mitgelieferte Schriften und Wörterbücher](#mitgelieferte-schriften-und-wörterbücher)

## Installieren

Die fertigen Pakete (x86_64) stehen bei jedem [Release](https://github.com/dreipac/Schreiber/releases/latest):

| System | Datei | Installieren |
|---|---|---|
| Windows | `Schreiber_…_x64-setup.exe` | Herunterladen und starten |
| Debian, Ubuntu, Linux Mint, Pop!_OS | `.deb` | `sudo apt install ./Schreiber_*_amd64.deb` |
| Arch Linux, Manjaro, EndeavourOS | `.pkg.tar.zst` | `sudo pacman -U schreiber-*-x86_64.pkg.tar.zst` |
| Fedora, openSUSE | `.rpm` | `sudo dnf install ./Schreiber-*.x86_64.rpm` |
| Alle anderen Linux-Systeme | `.AppImage` | ausführbar machen und starten |

Unter Linux braucht Schreiber WebKitGTK 4.1 (Ubuntu ab 22.04, Debian ab 12, aktuelle Versionen von Fedora, openSUSE und Arch). Das Windows-Setup ist nicht signiert: Meldet Windows „Der Computer wurde durch Windows geschützt“, geht es über „Weitere Informationen“ → „Trotzdem ausführen“ weiter.

Mehr dazu: [Linux](docs/LINUX.md) und [Windows](docs/WINDOWS.md).

## Alle Funktionen

### Dokumente und Dateien

- Neues Dokument (Strg+N).
- Word-Dokumente (`.docx`) und Schreiber-Dokumente (`.schreiber`) öffnen (Strg+O).
- Speichern (Strg+S), über den großen Knopf im Reiter „Start“ oder über „Datei“.
- Speichern unter (Strg+Umschalt+S) als Word-Dokument oder als `.schreiber`.
- Exportieren als PDF oder als Kopie im Word-Format.
- Drucken (Strg+P) mit Vorschau aller Seiten, Angaben zu Papier und Rändern und dem Druckdialog des Systems.
- Zuletzt verwendete Dateien auf der Startseite von „Datei“, mit Suche.
- Unter Linux: „Öffnen mit“ für `.docx` und `.schreiber` im Dateimanager.

![Datei-Ansicht mit Druckvorschau](docs/screenshots/drucken.png)

### Damit nichts verloren geht

- Eine geöffnete Word-Datei bleibt eine Word-Datei: Speichern schreibt in sie zurück.
- Vor dem ersten Überschreiben legt Schreiber eine Sicherungskopie des Originals an.
- Wurde beim Öffnen etwas nicht übernommen, sagt Schreiber, was, und schlägt beim Speichern eine Kopie „Name (bearbeitet).docx“ vor.
- Ungespeicherte Arbeit wird alle 10 Sekunden nebenher gesichert und nach einem Absturz wieder angeboten.
- Vor dem Verwerfen, Schließen und Aktualisieren fragt Schreiber nach.
- Die Titelleiste zeigt, ob alles gespeichert ist.

### Schreiben und Formatieren

- Rückgängig und Wiederholen (Strg+Z, Strg+Y).
- Schriftarten Calibri, Arial, Times New Roman, Cambria, Courier New, Inter und Eudoxus Sans. Für die Word-Schriften sind metrikgleiche Schriften dabei, damit die Zeilen gleich umbrechen.
- Schriftgröße wählen oder selbst eingeben, größer und kleiner stellen.
- Fett, kursiv, unterstrichen, durchgestrichen, tiefgestellt, hochgestellt.
- Texthervorhebung (Textmarker) in 15 Farben.
- Schriftfarbe: Automatisch, Designfarben und Standardfarben.
- Aufzählungen und nummerierte Listen mit mehreren Ebenen; Einzug vergrößern und verkleinern.
- Ausrichtung linksbündig, zentriert, rechtsbündig oder Blocksatz.
- Einzüge (erste Zeile, links, rechts) direkt am Lineal ziehen.
- Tabulatoren: Die Tab-Taste schreibt einen Tabulator. Tabstopps links, zentriert, rechts oder dezimal, mit Füllzeichen (Punkte, Striche, Linie), setzt du per Klick auf das Lineal (der Knopf links im Lineal wählt die Art) oder im Dialog „Tabstopps“ im Reiter „Start“. Ziehen verschiebt einen Stopp, aus dem Lineal herausziehen löscht ihn. Sie bleiben beim Öffnen und Speichern von Word-Dateien erhalten, auch wenn sie in Word aus der Formatvorlage kommen, und ebenso der Abstand der Standardtabstopps.
- Ausschneiden, Kopieren und Einfügen, auch von Bildern und Formen.

### Formatvorlagen

- Standard, Kein Leerraum, Überschrift 1 bis 3, Titel, Untertitel, Zitat, Intensives Zitat, Beschriftung, Fußnotentext und Endnotentext, mit denselben Namen wie in Word.
- Die Galerie im Menüband zeigt jede Vorlage in ihrer Schrift und Farbe.
- Vorlage ändern (Knopf „Ändern“ oder Rechtsklick auf die Vorlage): Schrift, Größe, fett, kursiv, unterstrichen, Farbe, Ausrichtung, Einzüge, erste Zeile eingerückt oder hängend, Abstand davor und danach, Zeilenabstand. Links zeigt eine große Vorschau mit Lineal das Ergebnis.
- Überschriften nummerieren: Zahlenart, Schreibweise mit eigenem Text, Startwert und was nach der Nummer folgt.
- Rechtsklick → „Auf Word-Standard zurücksetzen“.

![Formatvorlage ändern](docs/screenshots/formatvorlage.png)

### Seiten und Layout

- Echte Seiten mit Umbrüchen, so wie sie später gedruckt werden.
- Seitenumbruch (Strg+Eingabe), auch mitten in Listen.
- Papierformat A4, A5, A3, Letter oder Legal, hoch oder quer.
- Seitenränder aus Vorgaben oder mit eigenen Werten in Zentimetern.
- Seitenübersicht: alle Seiten als kleine Vorschauen; Seiten auswählen und löschen, Doppelklick springt zur Seite.

![Seitenübersicht](docs/screenshots/uebersicht.png)

### Einfügen

Seitenumbruch, Tabellen, Bilder, Formen, Links, Seitenzahl, Kopfzeile und Fußzeile.

![Formen einfügen](docs/screenshots/einfuegen.png)

### Tabellen

- Einfügen über ein Raster, in dem man die Größe wählt.
- Zeilen und Spalten darüber, darunter, links oder rechts einfügen; Zeilen, Spalten oder die ganze Tabelle löschen.
- Zellen verbinden und teilen.
- Zeilenhöhe und Spaltenbreite in Zentimetern eingeben oder die Linien mit der Maus ziehen.
- Text in der Zelle an neun Positionen ausrichten.
- Abstand vom Zellrand einstellen.
- Rahmen: alle, oben, unten, links, rechts, außen, innen, waagrechte oder senkrechte Innenlinien, kein Rahmen; durchgezogen, gestrichelt, gepunktet oder doppelt, mit Farbe und Breite.
- Schattierung der Zellen.
- Gitternetz für Tabellen ohne Rahmen ein- und ausblenden.
- Ganze Tabelle am Griff links oben markieren und verschieben.
- Tabellen laufen über mehrere Seiten.
- Tab in der letzten Zelle erzeugt eine neue Zeile mit denselben Eigenschaften.

![Tabelle bearbeiten](docs/screenshots/tabelle.png)

### Bilder

- Bild über den Dialog einfügen, aus der Zwischenablage einsetzen oder ins Fenster ziehen (PNG, JPEG, GIF, BMP).
- Größe am Bild ziehen oder in Zentimetern eingeben, Originalgröße, auf Textbreite.
- Zuschneiden und Zuschnitt zurücksetzen.
- Links, zentriert oder rechts ausrichten.
- „Frei verschieben“: Das Bild lässt sich überall auf der Seite ablegen; „Im Text“ setzt es wieder in die Zeile.
- Alternativtext.
- Rechtsklick-Menü, unter anderem mit „Bild ändern …“ und „Beschriftung einfügen …“.

### Formen und Textfelder

- Linien, Pfeile und Doppelpfeile, Rechtecke, Ellipse, Dreiecke, Raute, Parallelogramm, Trapez, Vielecke, Kreuz, Herz, Blockpfeile, Sterne und Sprechblasen.
- Mit der Maus aufziehen, verschieben, an acht Griffen oder mit Werten in Zentimetern in der Größe ändern; mit den Pfeiltasten fein verschieben.
- Füllfarbe, Konturfarbe und Konturstärke.
- Vor oder hinter den Text legen.
- Text in der Form (Doppelklick): Schrift, Größe, Farbe, fett und kursiv auch für einzelne Wörter, links, zentriert oder rechts, oben oder in der Mitte.
- Kopieren, Einfügen, Duplizieren und Löschen.
- Beschriftung zur Form.

![Formen mit Text](docs/screenshots/formen.png)

### Kopf- und Fußzeile

- Mit einem Doppelklick in den oberen oder unteren Seitenrand bearbeiten, mit Esc zurück zum Text.
- Drei Bereiche: links, Mitte, rechts.
- Seitenzahl und Seitenanzahl, die sich selbst zählen.
- Bild oder Logo mit einstellbarer Breite.
- „Erste Seite anders“.

### Links und Verweise

- Link einfügen, ändern oder entfernen (Strg+K).
- Ausgeschriebene Web- und E-Mail-Adressen werden beim Tippen zu Links.
- Strg+Klick öffnet den Link.
- Lesezeichen und Verweise auf Stellen im Dokument aus Word bleiben erhalten; Strg+Klick springt dorthin.

### Inhaltsverzeichnis

- Aus den Überschriften erzeugen, mit den Ebenen 1, 1 bis 2 oder 1 bis 3.
- Seitenzahlen ein- und ausblenden; Füllzeichen Punkte, Linie oder ohne.
- Aktualisieren und entfernen; die Ebene eines Absatzes direkt festlegen.
- Strg+Klick auf einen Eintrag springt zur Überschrift.
- In Word ist es ein echtes Verzeichnisfeld.

![Inhaltsverzeichnis](docs/screenshots/verzeichnis.png)

### Fußnoten und Endnoten

- Einfügen unter „Referenzen“ oder mit Strg+Alt+F und Strg+Alt+D.
- Ein Klick auf die Nummer öffnet ein kleines Feld zum Schreiben; der Text erscheint gleichzeitig unten auf der Seite.
- Die Nummern zählen sich selbst.
- Zählweise (1, a, A, i, I, *†‡), Startwert, Neubeginn auf jeder Seite und Schrift einstellbar.

![Fußnote schreiben](docs/screenshots/fussnote.png)

### Beschriftungen und Abbildungsverzeichnis

- Beschriftungen „Abbildung“, „Tabelle“ und „Gleichung“, die sich selbst nummerieren.
- Ein Verzeichnis je Bezeichnung, mit Seitenzahlen und Strg+Klick.

### Suchen und Ersetzen

- Suchen (Strg+F oder das Feld in der Titelleiste) und Ersetzen (Strg+H).
- Vorheriger und nächster Treffer, einzeln oder alle ersetzen.
- Groß- und Kleinschreibung beachten, nur ganze Wörter.

### Rechtschreibung

- Falsche Wörter werden beim Schreiben unterstrichen; Vorschläge gibt es mit Rechtsklick.
- Unter Linux sind Deutsch (Schweiz) und Englisch mitgeliefert. Unter Windows bestimmt Windows, welche Sprachen es gibt.
- Wird ein Dokument geöffnet, erscheinen die Unterstreichungen erst an den Stellen, an denen die Schreibmarke war.

### Ansicht

- Seitenübersicht, Lineal und Gliederung mit allen Überschriften ein- und ausblenden.
- Zoom von 50 bis 200 % (Statusleiste oder Strg+Mausrad).
- Größe der Programmoberfläche von 80 bis 150 %.
- Statusleiste mit Seitenzahl und Wörterzahl.
- Helles oder dunkles Farbschema; das Blatt bleibt weiß.

![Dunkles Farbschema](docs/screenshots/dunkel.png)

### Updates

Schreiber sucht auf Wunsch selbst nach neuen Versionen (abschaltbar unter „Datei“ → „Optionen“). Das Windows-Setup und das AppImage aktualisieren sich mit einem Klick, bei den anderen Paketen führt ein Knopf zur Download-Seite.

### Word-Dateien austauschen

Beim Öffnen und Speichern bleiben erhalten: Text und Zeichenformate, Überschriften und Formatvorlagen, Listen, Abstände und Einzüge, Tabellen mit Rahmen und Schattierung, Bilder (im Text und frei stehend, mit Zuschnitt), Formen, Linien und Textfelder, Seitenformat und Ränder, Kopf- und Fußzeile, Links und Lesezeichen, Fußnoten und Endnoten, Beschriftungen und Verzeichnisse.

## Tastenkürzel

| Kürzel | Funktion |
|---|---|
| Strg+N / O / S | Neu / Öffnen / Speichern |
| Strg+Umschalt+S | Speichern unter |
| Strg+P | Drucken |
| Strg+Z / Y | Rückgängig / Wiederholen |
| Strg+B / I / U | Fett / Kursiv / Unterstrichen |
| Strg+# / Strg++ | Tiefgestellt / Hochgestellt |
| Strg+Umschalt+L / E / R / J | Linksbündig / Zentriert / Rechtsbündig / Blocksatz |
| Strg+Umschalt+8 / 7 | Aufzählung / Nummerierung |
| Tab | Tabulator im Text; in Listen eine Ebene tiefer, in Tabellen nächste Zelle |
| Umschalt+Tab | Listenebene höher; vorige Zelle |
| Strg+Tab | Tabulator auch in einer Tabellenzelle |
| Strg+Eingabe | Seitenumbruch |
| Strg+K | Link |
| Strg+Alt+F / D | Fußnote / Endnote |
| Strg+F / H | Suchen / Ersetzen |
| Strg+Klick | Link oder Verzeichniseintrag folgen |
| Strg+Mausrad | Zoom |

## Was Schreiber nicht kann

Diese Dinge aus Word gibt es in Schreiber nicht. Beim Öffnen einer Datei meldet Schreiber, was davon betroffen ist, und das Original bleibt unverändert, solange du nicht darüber speicherst.

- Kommentare und Änderungsverfolgung (Änderungen werden angenommen).
- Diagramme und Gleichungen.
- Spaltensatz und mehrere Abschnitte.
- Senkrechte Striche an Tabstopps („Strich“-Tabulator in Word).
- Überschriften ab Ebene 4 und verschachtelte Tabellen.
- Andere Kopf- und Fußzeilen für gerade Seiten.
- Text, der um Bilder oder Textfelder herumfließt.
- Listen, Tabellen und Bilder in Fußnoten.
- Andere Felder wie Datum oder Querverweis bleiben als fester Text stehen.

## Für Entwickler

Schreiber ist mit Tauri 2 (Rust), React 19, TypeScript, Vite und TipTap gebaut.

Voraussetzungen unter Arch Linux (andere Systeme: [docs/LINUX.md](docs/LINUX.md)):

```bash
sudo pacman -S --needed nodejs npm rustup webkit2gtk-4.1 gtk3 libsoup3 base-devel librsvg openssl xdotool
rustup default stable
```

```bash
npm install
npm run tauri dev      # App mit Hot Reload
npm run dev            # nur das Frontend im Browser
npm run build          # TypeScript prüfen und Frontend bauen
npm test               # Tests
```

Unter Linux aus dem Quelltext installieren (`--entfernen` nimmt es wieder weg):

```bash
./scripts/install.sh
```

Wie ein Release entsteht, steht in [docs/RELEASE.md](docs/RELEASE.md).

**Vergleichstest mit LibreOffice:** `tests/compare/run.sh` baut eine `.docx`, lässt LibreOffice daraus ein PDF machen und vergleicht Seite für Seite und Zeile für Zeile mit dem Editor. Dafür braucht es `libreoffice-fresh`, `ttf-carlito`, `ttf-liberation`, `ttf-caladea` und `poppler`. Im Entwicklungsmodus helfen in der Konsole `__fill(24)`, `__fillMixed(40)`, `__verify()` und `__overflow()`.

| Pfad | Inhalt |
|---|---|
| `src/editor/` | Editor (TipTap), Seitenmodell, Schriften, Umbruch-Rechnung |
| `src/components/` | Menüband, Datei-Ansicht, Titel- und Statusleiste, Dialoge |
| `src/document/` | Öffnen, Speichern, Drucken, automatisches Sichern |
| `src/export/`, `src/import/` | Word-Export und Word-Import |
| `src/styles/` | Design-Tokens und Grundregeln |
| `src-tauri/` | Rust-Teil: Fenster, Dateien, Sicherungen, Wörterbücher |
| `branding/` | Logo |
| `tests/compare/` | Vergleichstest gegen LibreOffice |

## Mitgelieferte Schriften und Wörterbücher

- Schriften: Carlito, Arimo, Tinos, Cousine, Caladea, Inter, Eudoxus Sans und Noto Sans (`src/assets/fonts/`, OFL).
- Wörterbücher: Deutsch (Schweiz) aus igerman98 (GPL 2/3) und Englisch aus SCOWL (MIT/BSD), mit ihren Lizenztexten in `src-tauri/dictionaries/`.
