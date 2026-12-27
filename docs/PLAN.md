# Plan: Schreiber

Eine eigenständige Textverarbeitung für Linux im Design des Wissenszentrums. Sie kann nur, was gebraucht wird, und exportiert `.docx`, die in Word gleich aussieht.

## Leitplanken

- **Fester Funktionsumfang.** Wir bauen nur, was wir pixelgenau nach Word exportieren können. Alles andere bleibt weg, bis es sitzt.
- **Design aus dem Wissenszentrum.** Tokens, Buttons und UI-Bausteine werden übernommen, nicht neu erfunden.
- **Prüfen statt hoffen.** Ein Test macht die exportierte `.docx` mit LibreOffice zu PDF und vergleicht sie mit der Editor-Ansicht.

## Was aus dem Wissenszentrum übernommen wird

| Baustein | Quelle im Wissenszentrum |
|---|---|
| Design-Tokens, Buttons, Grundregeln | `src/styles/` |
| Titelleiste, Farbschema-Umschalter | `src/components/layout/TitleBar.*`, `src/lib/appTheme.tsx` |
| Word-Export (Überschriften, Listen, Tabellen, Bilder) | `src/lib/export/docx.ts`, `settings.ts` |
| Editor-Grundlage | `src/components/docs/DocEditor.tsx`, `DocToolbar.tsx` (TipTap) |
| Vorschau der `.docx` | `docx-preview` |

## Phasen

| Phase | Inhalt | Fertig, wenn … |
|---|---|---|
| **0 Grundgerüst** | Tauri-Projekt für Linux, Tokens und UI-Bausteine, Fenster mit Titelleiste, leere A4-Seite | App startet nativ und sieht aus wie das Wissenszentrum |
| **1 Schreiben** (gebaut, siehe unten) | Seiten-Ansicht mit echten Umbrüchen, Absatzformate, fett, kursiv, unterstrichen, Schrift und Größe, Listen, Ausrichtung, Rückgängig | Ein Brief lässt sich komplett schreiben |
| **2 Speichern und Export** (gebaut, mit LibreOffice verglichen) | Eigenes Format, Öffnen und Speichern, Export als `.docx`, Vergleichstest mit LibreOffice | Die Datei sieht in Word und LibreOffice wie im Editor aus |
| **3 Tabellen und Bilder** (gebaut, siehe unten) | Tabellen, Bilder, Kopf- und Fußzeile, Seitenzahlen | Ein Angebot oder Bericht funktioniert |
| **4 Import** (gebaut) | `.docx` öffnen und weiterbearbeiten | Eine Word-Datei lässt sich öffnen und wieder exportieren |
| **5 Büroalltag** (gebaut, siehe unten) | Drucken und PDF, Suchen und Ersetzen, Rechtschreibung, Startmenü | Damit lässt sich im Alltag arbeiten |
| **Später** | Vorlagen, Inhaltsverzeichnis, Kommentare, Änderungen nachverfolgen | nur bei Bedarf |

## Phase 1: wie die Seiten funktionieren

- **Ein durchgehender Editor.** Der Text ist ein einziger TipTap-Editor, keine Seiten als einzelne Container. Dadurch bleiben Auswahl, Cursor und Rückgängig über Seitengrenzen hinweg einfach.
- **Umbruch durch Platzhalter.** An jeder Seitengrenze steht ein unsichtbares Element ohne Breite, das die Zeile davor so hoch macht, dass der Text auf der nächsten Seite oben beginnt. So kann auch mitten in einem Absatz umbrochen werden, und Blocksatz bleibt erhalten.
- **Rechnung.** `src/editor/pagination/measure.ts` liest aus dem Browser, wo Zeilen umbrechen, und bildet die Zeilenbox wie der Browser (Grundlinie, Grundschrift des Absatzes, gerundete Zeilenhöhen). `layout.ts` verteilt die Zeilen auf Seiten (rein, getestet) mit Witwen-/Waisenregel und „Überschrift nicht allein am Seitenende“. Sie läuft ohne die Platzhalter und wiederholt sich, bis das Ergebnis stabil ist.
- **Geprüft** im Browser: Abweichung der ersten Zeile je Seite unter 0,05 px, kein Text in Rand oder Lücke, auch nach mehreren hundert zufälligen Bearbeitungen (Einfügen, Löschen, Schrift, Größe, Überschrift, Listen, Rückgängig). Rechenzeit rund 15 ms bei 160 Absätzen.
- **Einheiten** sind Twips wie in Word (A4 = 11906 × 16838), Schriften tragen die Word-Namen und stehen auf den metrikgleichen Ersatzschriften.

## Phase 2: Speichern und Export

- **Datei:** `.schreiber` ist JSON: `{ format, version, page, content }`. `content` ist das TipTap-Dokument. Gelesen wird streng (klare Fehlermeldung bei fremden, kaputten oder neueren Dateien), geschrieben atomar (Nachbardatei, dann umbenennen).
- **Export:** `src/export/docx.ts` baut direkt aus dem TipTap-JSON, nicht aus HTML. Die Formatvorlagen (Normal, Überschrift 1 bis 3, Listenabsatz) tragen dieselben Werte wie `editor.css`. Jede Liste bekommt eine eigene Nummerierung (jede beginnt bei 1). Unbekannter Inhalt wird nicht still weggelassen, der Export bricht mit einer Meldung ab.
- **Absatzmarke:** Hat ein Absatz durchgehend eine andere Größe oder Schrift, bekommt auch die Absatzmarke sie (wie in Word beim Markieren eines ganzen Absatzes). Sonst bliebe die Marke bei 11 pt.
- **Vergleichstest:** `tests/compare/run.sh` (braucht LibreOffice, siehe README).

### Wie genau Editor und Export übereinstimmen

Gemessen mit `tests/compare/run.sh` (LibreOffice 26.8 mit Carlito, Liberation und Caladea; Beispieldokument mit 4 Seiten, 160 Zeilen):

- Seitenzahl, Anzahl der Zeilen und Zeilen je Seite stimmen überein (42 / 44 / 44 / 31).
- Ohne Blocksatz 157 von 161 Zeilen mit gleichem Umbruch, mit Blocksatz 148 von 160. Alle Abweichungen sind Grenzfälle: eine Zeile, in die ein Wort auf 0,05 px genau passt oder nicht, oder LibreOffice schiebt ein „€“ nicht mehr in die Zeile.

Was dafür im Editor nötig war (alles in `editor.css`, `ParagraphMark.ts`, `Pagination.ts`):

- **`white-space: pre-wrap`** statt `break-spaces` (ProseMirror setzt das). Bei `break-spaces` zählt ein Leerzeichen am Zeilenende zur Breite, und Zeilen brechen ein Wort zu früh um. Word und LibreOffice lassen es überstehen.
- **Blocksatz wie Word 2013+:** Leerzeichen dürfen bis zu 20 % schmaler werden, bevor eine Zeile umbricht (gemessen: größte angenommene Stauchung 19,7 %). Im Editor ein negativer Wortabstand von 20 % der Leerzeichenbreite je Schrift; der Blocksatz zieht die Zeile wieder auf volle Breite, nur die Umbruchstellen ändern sich. Die letzte Zeile eines Absatzes wird dadurch um bis zu 0,66 px je Leerzeichen enger.
- **Absatzmarke:** Ist der ganze Text eines Absatzes einheitlich formatiert (z. B. 9 pt), bekommt auch die Grundschrift des Absatzes diese Größe, wie die Absatzmarke in Word. Sonst wären die Zeilen höher als in Word. Der Export schreibt dieselbe Regel in die Datei.
- **Umbruch-Platzhalter vor dem Leerzeichen** am Zeilenende, damit es überstehen darf.
- **Zeilenabstand** exakt 259/240.

### Bekannte Unterschiede Editor und Word

- Gemischt formatierte Absätze: Zeilen, die nur aus kleinerer Schrift bestehen, sind im Editor so hoch wie die Grundschrift (11 pt); Word nimmt die Höhe des Textes auf der Zeile.
- Zeilen, die mit Umschalt+Enter enden, streckt Word im Blocksatz, der Browser nicht.
- Überschriften nutzen Calibri statt Calibri Light (nicht frei verfügbar), im Editor wie im Export.
- Cambria und Courier New: Caladea und Liberation Mono haben andere Zeilenhöhen als die Word-Schriften. Editor und Export rechnen mit den Werten der Word-Schriften, LibreOffice mit denen der Ersatzschriften; hier weicht LibreOffice von Word ab, nicht der Editor.
- Gemessen wurde mit LibreOffice, nicht mit Word. Word selbst konnte ich nicht prüfen.

### Offen aus Phase 1

- Prüfen im echten Fenster (WebKitGTK). Die Messungen oben stammen aus Chromium.
- Calibri Light gibt es nicht frei, Überschriften nutzen normales Calibri.
- Zoom: 50 bis 200 % (Statusleiste oder Strg + Mausrad).

## „Sieht in Word gleich aus“: die drei Hebel

1. **Festes Seitenmodell:** A4, feste Ränder, Seitenumbrüche im Editor. TipTap bringt das nicht mit, wir bauen es mit CSS und einer Umbruch-Logik.
2. **Schriften:** Calibri und Arial gibt es unter Linux nicht. Wir nehmen Carlito und Liberation Sans, die dieselben Maße haben, damit Zeilen an denselben Stellen umbrechen. Die Schriften werden mit der App ausgeliefert.
3. **Vergleichstest:** `.docx` → LibreOffice (headless) → PDF → Vergleich mit dem Editor.

## Drucken und PDF

`src/document/print.ts` baut je Seite ein Blatt in Papiergröße, das auf eine Kopie der Seitenfläche blickt; gedruckt wird mit `PrintOperation` von WebKitGTK (`src-tauri/src/desktop.rs`), Ränder 0, Papier in der Größe des Dokuments. So stimmen Umbrüche und Lagen mit dem Editor überein. Zwei Dinge sind dafür nötig: Jedes Blatt ist ein Fenster zum Rollen und die Kopie ein Inline-Block, sonst bricht WebKit beim Drucken selbst noch einmal um und verschiebt die Zeilen an den Seitenenden.

## Tempo bei langen Dokumenten

Der teure Teil ist, die Zeilen aller Absätze zu vermessen. Unveränderte Absätze (derselbe ProseMirror-Knoten, gleiche Maße) kommen deshalb aus einem Zwischenspeicher (`MeasureCache` in `pagination/measure.ts`); neu begonnen wird bei anderer Seite, anderen Formatvorlagen oder Schriften. Gemessen in WebKitGTK, je Tastendruck: 5 Seiten 19 ms (vorher 30), 48 Seiten 43 ms (vorher 170). Die Umbrüche sind dieselben wie ohne Zwischenspeicher.

## Windows

Angepasst, noch nicht dort ausprobiert; Bauen und Testliste in [WINDOWS.md](WINDOWS.md). Je System eigen sind Drucken, PDF und die Einrichtung der WebView: `desktop.rs` (WebKitGTK), `desktop_windows.rs` und `webview2.rs` (WebView2). Das PDF schreibt WebView2 direkt (`PrintToPdf`); Drucken öffnet den Druckdialog von Windows (`ShowPrintUI`). Der meldet nicht, wann er fertig ist, deshalb bleiben die Druckblätter stehen, bis wieder geklickt oder getippt wird (`document/print.ts`). Ob ein anderes Schreiber noch läuft, zeigt auf beiden Systemen eine Sperrdatei neben seiner Sicherung.

## Offene Entscheidungen

- ~~Eigenes Dateiformat~~ entschieden für Phase 2: JSON (`.schreiber`). Bilder liegen in Phase 3 als Base64 in der JSON-Datei (Version bleibt 1; Kopf- und Fußzeile sind optionale Felder `header` und `footer`). Ein ZIP mit `document.json` und den Bildern bleibt möglich, die Versionsnummer erlaubt den Wechsel.
- Paketierung: AppImage (jetzt eingestellt) oder PKGBUILD für Arch?
- Fenster ohne Systemleiste: unter KDE und Wayland prüfen, ob Verschieben und Größe ändern sauber laufen.

## Phase 3: Tabellen, Bilder, Kopf- und Fußzeile

- **Tabellen:** Einfügen über Raster (Reiter Einfügen), Reiter „Tabelle“ mit Zeilen/Spalten, Verbinden/Teilen, „Rahmen“ und „Schattierung“. „Teilen“ teilt jede Zelle in gewählte Spalten und Zeilen wie in Word (`table/grid.ts`). Eine Tabelle bleibt innerhalb der Seitenränder: Beim Einfügen von Spalten rücken alle zusammen, Breiten aus Word bleiben, solange man die Spalten nicht ändert. Spalten- und Zeilenlinien zieht man wie in Word (`table/tableDrag.ts`); eine Zeile hat damit eine Mindesthöhe (`rowHeight`, Word `trHeight`). Bei Spalten gilt: zwischen zwei Spalten gibt die eine ab, was die andere bekommt; am rechten Rand wird die Tabelle breiter (bis zum Seitenrand) oder schmaler. Im Reiter außerdem: Höhe und Breite als Zahl, Zeilen und Spalten gleich verteilen, neun Ausrichtungen (senkrecht `valign` an der Zelle), „Abstände“ (Zellbegrenzungen der ganzen Tabelle, Attribut `cellMargins`) und „Gitternetz“ (gestrichelte Hilfslinien, nur Ansicht). Rahmen gelten je Zellseite mit Stil, Stärke und Farbe (`table/borders.ts`, Attribut `borders`), eine gemeinsame Kante gehört beiden Zellen; „Schattierung“ hat Word-Design- und Standardfarben, auf dunkler Füllung ist die automatische Schrift weiß. Beides geht nach Word und kommt von dort zurück. Der Griff links oben (`TableHandle.tsx`) markiert per Klick die Tabelle und verschiebt sie per Ziehen (mit Umriss, Linie, Zeilenzahl; ins Leere unten entstehen leere Zeilen davor; Esc bricht ab). Schreiben davor und danach: Klick knapp über eine Tabelle ohne Zeile davor, Eingabe am Anfang der ersten Zelle, Doppelklick ins Leere unter dem Text. Zellen enthalten Absätze und Listen (keine Überschriften, Bilder, verschachtelten Tabellen). Umbruch zwischen Zeilen (Abstandszeile im Editor), Export mit festem Layout, Spaltenbreiten in Twips, Zeilen `cantSplit`.
- **Bilder:** eigener Block, Größe per Ziehpunkt oder Breite in cm, Ausrichtung, Alternativtext, Einfügen per Dialog, Einfügen und Ziehen von Bilddateien. Export als `ImageRun`. Zuschneiden wie in Word (`crop.ts`, Attribut `crop` mit dem Anteil je Kante, Word `srcRect`): das Bild bleibt ganz erhalten; Eingabe oder Klick daneben übernimmt, Esc verwirft. Rechtsklick: Ausschneiden, Kopieren, Zuschneiden, Bild ändern, Größe, Ausrichtung, Löschen.
- **Formen:** „Einfügen → Formen“ (Linien und Pfeile, Rechtecke, Standardformen, Blockpfeile, Sterne, Sprechblasen; `shapes.ts`, Namen wie `prstGeom` in Word), auf dem Blatt aufziehen (Umschalt: gleiche Seiten bzw. 45°). Sie hängen an einem Absatz (Attribut `shapes`, nicht in Tabellen), lassen sich ziehen, an Griffen ändern, mit Pfeiltasten schieben, mit Strg+C/V kopieren und mit Entf löschen. Reiter „Form“ und Rechtsklick: Füllung, Kontur, Größe, vor oder hinter den Text. Formen hinter dem Text fasst man dort an, wo keine Schrift steht. Export als Word-Form, Import derselben Arten. Noch ohne Text in der Form und ohne Drehen.
- **Kopf- und Fußzeile:** gleich auf allen Seiten, 1,27 cm vom Papierrand, je mit drei Platzhaltern nebeneinander (links, Mitte, rechts). Ein leerer Platzhalter bleibt weiß und zeigt nichts; beim Bearbeiten steht dort ein Hinweis („Kopfzeile links“ usw.), ein Klick öffnet ihn, Tab springt zum nächsten. Bearbeitet wird an Ort und Stelle (Doppelklick in den oberen oder unteren Seitenrand, der Platzhalter ergibt sich aus der Stelle, oder Einfügen → Kopfzeile/Fußzeile); der Rand ist dabei nur eine gestrichelte graue Linie. Der Reiter „Kopf- und Fußzeile“ kommt zu den anderen dazu (wie „Tabelle“ und „Bild“ durch eine Linie von den festen Reitern getrennt). In Word ist es ein Absatz je Zeile mit einem Tabulator in der Mitte und einem am rechten Rand; beim Import werden die Teile an den Tabulatoren (auch `ptab`) auf die Platzhalter verteilt. Dateien der ersten Fassung (ein Dokument aus Absätzen) kommen nach der Ausrichtung der Absätze in die Platzhalter. Felder „Seitenzahl“ und „Seitenanzahl“ (Word: `PAGE`, `NUMPAGES`). Eine hohe Kopfzeile schiebt den Text nach innen wie in Word (Rand = max(Einstellung, 1,27 cm + Höhe)). Voreinstellungen für Seitenzahlen unter Einfügen → Seitenzahl.

## Seitenumbruch

Einfügen → Seitenumbruch oder Strg+Eingabe beginnt eine neue Seite: Der Absatz dahinter bekommt die Eigenschaft „Seitenumbruch davor“ (`pageBreakBefore`, Attribut an Absatz und Überschrift; im Export Word-Eigenschaft gleichen Namens). Die Umbruchrechnung (`breakBefore` in `layout.ts`) beginnt dort immer eine Seite, aber keine leere, wenn der Block ohnehin oben steht. Rückgängig: Rücktaste am Anfang des Absatzes. Nicht in Listen und Tabellen. Nach dem Einfügen rollt die Ansicht weich zur neuen Seite (`scroll.ts`; bei „Bewegung reduzieren“ ohne Übergang), der Cursor steht oben darauf. Ebenso weich folgt sie beim Löschen, wenn die Schreibmarke aus der Sicht gerät oder eine Seite wegfällt; bis dahin behält die Seitenfläche ihre Höhe, damit nichts springt.

## Word-Dateien öffnen (Import)

Datei → Öffnen (Strg+O) nimmt `.docx` und `.schreiber`. Gelesen wird `src/import/docx.ts` (ZIP mit jszip, eigener kleiner XML-Leser in `src/import/xml.ts`), direkt in das Dokument des Editors, nicht über HTML.

- **Übernommen:** Absätze und Überschriften 1 bis 3 (über Name der Vorlage oder Gliederungsebene), fett, kursiv, unterstrichen, durchgestrichen, hoch/tief, Textmarker und Schattierung am Text, Hyperlinks auf Web und E-Mail, Schriftart und -größe, Textfarbe, Ausrichtung, Zeilenumbrüche, Aufzählungen und Nummerierungen (verschachtelt, Nummern zählen über Unterbrechungen weiter), Tabellen (verbundene Zellen, Füllfarbe, Spaltenbreiten), Bilder (PNG, JPEG, GIF, BMP), Seitengröße und Ränder (letzter Abschnitt), Kopf- und Fußzeile mit Seitenzahl und Seitenanzahl, die Formatvorlagen Standard und Überschrift 1 bis 3 (samt Schrift aus dem Design der Datei), Inhaltsverzeichnis (wird durch das des Editors ersetzt, das sich selbst aktuell hält; ein Absatz „Inhaltsverzeichnis“ davor wird sein Titel), Seitenumbrüche (im Text, „Seitenumbruch davor“ und Abschnittswechsel auf die nächste Seite), die Nummern nummerierter Überschriften (als Text vor der Überschrift, so wie Word sie zählt).
- **Wie der Text aussieht:** Aus Standardwerten, Absatzvorlage, Zeichenvorlage und direkter Formatierung wird die Schrift jedes Laufs berechnet; am Text bleibt nur der Unterschied zur Vorlage des Editors, damit Vorlagenänderungen weiter wirken.
- **Ebenfalls übernommen:** eigene Abstände, Zeilenabstände und Einzüge einzelner Absätze (auch Abstände zwischen Listenpunkten), Bilder in Tabellenzellen, Zellen ohne Rahmen, „Erste Seite anders“, die Formen aus Phase 3 samt Linien, wenn sie am Absatz verankert sind, Zuschnitte von Bildern, sowie die Schrift Eudoxus Sans (mitgeliefert, OFL).
- **Bilder in Kopf- und Fußzeile** (Logos) stehen in der Zeile ihres Platzhalters (Knoten `inlineImage`). Frei positionierte kommen je nach Lage nach links, in die Mitte oder nach rechts, mit Meldung; Hintergrundbilder und hohe Grafiken entfallen, mit Meldung.
- **Nicht übernommen, mit Meldung nach dem Öffnen:** Kapitälchen, ausgeblendeter Text, Verweise auf Stellen im Dokument und Links auf Dateien (Text bleibt), Fußnoten, Kommentare, Textfelder, Diagramme, Gleichungen und andere Formen, andere Bildformate, schwebende Bilder (stehen im Text), Spaltenumbrüche, Spaltensatz, Felder wie Datum oder Querverweis (werden fester Text), Tabulatoren (werden zu Leerzeichen), genaue und Mindest-Zeilenabstände, eigene Abstände in Kopf- und Fußzeile, Überschriften ab Ebene 4, verschachtelte Tabellen, gerade Seiten mit eigener Kopfzeile, nicht vorhandene Schriften (werden durch Calibri, Arial, Times New Roman, Cambria oder Courier New ersetzt). Änderungsverfolgung: Einfügungen werden übernommen, Löschungen entfallen.
- **Speichern:** Ohne Verluste bleibt das Dokument an der Word-Datei, Strg+S schreibt in sie zurück. Mit Verlusten hat es noch keine Datei: Speichern schlägt „Name (bearbeitet).docx“ vor, das Original wird nur nach Rückfrage überschrieben. Vor dem ersten Überschreiben wird das Original in den Datenordner der App kopiert (`backups/`); scheitert das, wird nicht gespeichert. Die Liste der Verluste ist nur so gut wie die Erkennung im Import: Was er weder übernimmt noch meldet, geht beim Zurückschreiben verloren (darum die Sicherung).
- **Automatisches Sichern** (`src/document/recovery.ts`): ungespeicherte Stände alle 10 Sekunden nach `recovery/<Prozessnummer>.json`, angeboten wird beim Start, was zu keinem laufenden Schreiber gehört. In die Datei des Dokuments wird dabei nie geschrieben.
- Das alte `.doc` und kennwortgeschützte Dateien lehnt der Import mit einem Hinweis ab.
- Getestet mit dem eigenen Export (Rundlauf), von Hand gebauten Dateien im Aufbau von Word und einer von LibreOffice geschriebenen Datei; mit Dateien aus Word selbst noch nicht.

## Formatvorlagen und Inhaltsverzeichnis

- **Aussehen der Oberfläche:** neutrales Schwarzgrau wie im Wissenszentrum (hell: Papierweiß), betont wird nur mit Weiß bzw. Tinte; Farbe gehört dem Dokument. Schrift der Oberfläche ist Noto Sans, mitgeliefert. Werte in `src/styles/tokens.css`, Vorlage dazu in `docs/design-vorschau.html`. Markierungen auf dem Papier (Zellen, Bildrahmen) haben eine eigene dunkle Farbe (`--paper-mark`), weil das Papier in beiden Schemas weiß ist.
- **Lineal über den Seiten:** zeigt cm ab dem Textrand und die Einzüge des Absatzes an der Schreibmarke, folgt dem Zoom und bleibt beim Blättern stehen. Es zeigt nur an; ändern lassen sich Einzüge in den Formatvorlagen (am einzelnen Absatz kommen sie aus Word). In Listen, Tabellen, Kopf- und Fußzeile ohne Marken.
- **Formatvorlagen ändern:** „Ändern“ (Stift) in der Galerie (Start) oder Rechtsklick auf eine Vorlage öffnet einen Dialog für Schriftart, Größe, fett, kursiv, unterstrichen und Farbe sowie den Absatz (Einzug links und rechts, erste Zeile/hängend, Abstand vor und nach, Zeilenabstand), mit einem Stück Papier in echter Größe und einem Lineal darüber: Die drei Marken (erste Zeile, Einzug links, Einzug rechts) lassen sich ziehen oder mit den Pfeiltasten schieben, in Schritten von 0,25 cm; „Auf Word-Standard zurücksetzen“ gibt es ebenfalls. Gilt für Standard und Überschrift 1 bis 3, wirkt auf alle Absätze, die nicht selbst anders formatiert sind (Editor: CSS-Variablen `--st-*`, Export: Vorlagen der `.docx`), wird in der `.schreiber`-Datei als `styles` gespeichert (fehlt es, gelten die Werte von Word). **Nummerierung der Überschriften:** Im selben Dialog (nur Überschrift 1 bis 3) wählt man die Nummerierung, wie die Mehrstufige Liste in Word, die mit den Überschriften verknüpft ist: Zahlenart (1, a, A, i, I), Schreibweise (1, 1., 1) und ab Ebene 2 auch 1.1), unter „Mehr“ der Startwert, was danach folgt (Tabulator, Leerzeichen, nichts) und ein eigener Text mit `%1` bis `%3`. Wo Nummer und Text stehen, bestimmen Einzug links und erste Zeile (hängend). Editor: CSS-Zähler `hn1` bis `hn3` und eine `::before`-Marke (zurückgesetzt wird mit `counter-set`, nicht mit `counter-reset`, das bei Geschwistern nichts zurücksetzt); das Inhaltsverzeichnis zeigt die Nummern (`headingLabels` in `src/editor/numbering.ts`). Export: eine Mehrstufige Liste, deren Ebenen über `pStyle` mit Heading1 bis 3 verknüpft sind, die Vorlagen tragen `numPr`; der Titel des Verzeichnisses bleibt ohne Nummer. Import: hängt die Nummerierung an der Vorlage (Ebene = Überschriftenebene, bekannte Zählart), wird sie Nummerierung der Formatvorlage und nicht mehr Text vor der Überschrift; nur abweichende Nummerierungen einzelner Überschriften bleiben Text, mit Hinweis. Nicht wie in Word: ist die Nummer breiter als der hängende Einzug, springt der Text nicht zum nächsten Tabulator, und die Nummer wird nicht unterstrichen. Fett/kursiv abschalten in einer fetten Überschrift geht über eine ausdrückliche Auszeichnung (`boldOff`/`italicOff`).
- **Inhaltsverzeichnis** (Reiter „Referenzen“): Block aus Titel und je einer Zeile pro Überschrift 1 bis 3 mit Punkten und Seitenzahl; hält sich bei Änderungen an Überschriften und Seitenumbruch selbst aktuell, Strg+Klick springt zur Überschrift. „Text hinzufügen“ setzt die Ebene des Absatzes. Export: echtes Word-Feld `TOC \h \o "1-3" \u \z` mit den angezeigten Einträgen, Überschriften als `_Toc`-Lesezeichen, Vorlagen TOC 1 bis 3 und „TOC Heading“.
- **Reiter „Inhaltsverzeichnis“:** Ein Klick ins Verzeichnis rahmt es gestrichelt ein und öffnet den Reiter; er ist da, solange das Verzeichnis markiert ist. Aktualisieren, Ebenen (1, 1–2, 1–3), Seitenzahlen ein/aus, Füllzeichen (Punkte, Linie, ohne), Entfernen. Die Werte stehen am Block (`levels`, `numbers`, `leader`), gehen als `\o`, `\n` und Tabulator-Füllzeichen nach Word und werden beim Öffnen daraus gelesen.
- **Textfarbe:** Start → „A“ mit Farbbalken (letzte Farbe) und Pfeil für die Auswahl: Automatisch, die Standardfarben von Word, „Farbe der Formatvorlage“ (nimmt die direkte Farbe wieder weg) und „Andere Farbe“. Gespeichert als `color` an `textStyle` (Hex oder `auto`, ohne Wert gilt die Vorlage). Ist ein ganzer Absatz einfarbig, haben auch Absatzmarke, Aufzählungszeichen und Nummer die Farbe. Export und Import als `w:color`. Aus eingefügtem HTML werden Schwarz und fast Weiß nicht übernommen.
- **Absatzwerte der Vorlagen:** Einzüge in Twips (Maske in cm), Abstände vor/nach in Twips (Maske in pt), Zeilenabstand als Word-Wert `w:line` (240 = einfach, 259 = 1,08; nur Vielfache, kein „Genau“/„Mindestens“). Editor: CSS-Variablen `--st-*-ind-left|ind-right|first|before|after|lm`. Export: Standard in den Dokumentvorgaben (alle Vorlagen erben sie), Überschriften ausdrücklich, Kopf-/Fußzeile ohne Einzug. Import: aus `styles.xml` (Vorlagenkette); Absätze, die davon abweichen, melden „Absatzabstände …“. Gegen LibreOffice gemessen (Abstand vor/nach, 1,5-facher Zeilenabstand, Einzug links und erste Zeile): Abstände und Einzug stimmen überein.
- **Abstände:** Zwischen zwei Absätzen gilt der größere der beiden Abstände (nach dem oberen, vor dem unteren), nicht die Summe. So macht es Word standardmäßig und LibreOffice (gemessen); der Editor rechnete bis hierher die Summe (8 pt zu viel vor Überschrift 1).

Bekannte Abweichungen:

- Unterstrichen in einer Vorlage lässt sich im Text nicht einzeln abschalten (nur fett und kursiv).
- Die Punkte im Inhaltsverzeichnis sind im Editor eine feste Folge von Punkten, in Word Tabulator-Füllzeichen; Zeilenlängen stimmen, die Lage einzelner Punkte nicht.

- LibreOffice rundet Zeilenhöhen auf ganze Twips; Tabellenzeilen sind dort 13,95 pt, im Editor 13,93 pt. In sehr langen Tabellen (100 Zeilen) kann deshalb eine Zeile mehr oder weniger auf einer Seite stehen.
- Bildzeilen haben im Editor genau die Bildhöhe; ob Word darunter noch den Schriftabstand (Descent) ergänzt, ist nicht gegen Word geprüft.
- Keine eigenen Kopfzeilen für gerade und ungerade Seiten; Calibri Light fehlt (Carlito hat keinen Schnitt dafür).
- Kopf- und Fußzeile enthalten nur Absätze mit Text, Schrift und Feldern; die Ausrichtung ergibt sich aus dem Platzhalter (links, Mitte, rechts). Tabulatoren in Kopfzeilen aus Word, die auf andere Stellen als Mitte und rechten Rand zeigen, werden dem nächstliegenden Platzhalter zugeordnet.

## Funktionsumfang für Phase 1 bis 3 (zur Korrektur)

Absatzformate (Überschrift 1 bis 3, Fließtext), fett, kursiv, unterstrichen, Schriftart und -größe, Textfarbe, Aufzählung und Nummerierung, Ausrichtung, Seitenränder, Tabellen, Bilder, Kopf- und Fußzeile, Seitenzahlen.
