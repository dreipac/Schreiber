# Änderungen

## 0.5.0 (01.01.2027)

### Neu

- Tabulatoren: Die Tab-Taste schreibt einen Tabulator (Strg+Tab auch in einer Tabellenzelle).
- Tabstopps links, zentriert, rechts oder dezimal, mit Füllzeichen (Punkte, Striche, Linie). Ein Klick auf das Lineal setzt einen Stopp, der Knopf links im Lineal wählt die Art; Ziehen verschiebt, aus dem Lineal herausziehen löscht. Der Dialog „Tabstopps“ im Reiter „Start“ setzt sie mit genauen Werten.
- Word-Dateien: Tabstopps aus Absatz und Formatvorlage werden übernommen und beim Speichern geschrieben, ebenso der Abstand der Standardtabstopps. Tabulatoren werden nicht mehr zu Leerzeichen.

### Behoben

- Tabellen, Formen und ihre Linien standen in langen Dokumenten (ab etwa Seite 20) um eine Zeile zu hoch und überdeckten den Text darüber.

## 0.4.0 (31.12.2026)

### Neu

- Speichern-Knopf: groß ganz links im Reiter „Start“, mit neuem Symbol (Strg+S geht weiterhin überall).
- Formatvorlagen: Die Galerie zeigt jede Vorlage in ihrer Farbe, auch im dunklen Farbschema.
- Formatvorlagen: Ein Rechtsklick auf eine Vorlage bietet „Ändern …“ und „Auf Word-Standard zurücksetzen“.
- Formen: Im Text einer Form lassen sich einzelne Wörter fett, kursiv, größer, kleiner oder farbig setzen (über den Reiter „Start“). Das bleibt beim Speichern und Öffnen von Word-Dateien erhalten.
- Formen: Der Text in einer Form lässt sich mit der Maus markieren.
- Fußnoten und Endnoten: Ein Klick auf die Nummer (statt Doppelklick) öffnet ein kleines Feld direkt daneben, mit „Fertig“ und „Löschen“. Enter oder Esc schließt es, Umschalt+Enter beginnt einen neuen Absatz. Der Text erscheint gleichzeitig unten auf der Seite.
- Fußnoten und Endnoten: neue Galerie unter „Referenzen“ mit je einer Kachel, die Nummer und Schrift zeigt. „Ändern“ öffnet einen Dialog für beide (Zählweise, Startwert, Neubeginn je Seite, Schrift, Vorschau); Rechtsklick auf eine Kachel ändert oder setzt zurück.

### Oberfläche

- Alle Reiter des Menübands sind neu geordnet, mit benannten Gruppen: Einfügen (Seitenumbruch steht ganz links), Layout, Ansicht, Referenzen, Tabelle, Bild, Form, Kopf- und Fußzeile und Inhaltsverzeichnis.
- Reiter „Start“: ohne Gruppennamen und Zwischenlinien, mit einer einzigen Trennlinie rechts vom Speichern-Knopf und mehr Luft nach oben und unten.
- Beim Wechseln des Reiters blendet das Menüband weich über (nicht, wenn im System weniger Bewegung eingestellt ist).
- Reiter „Form“: Breite und Höhe als beschriftete Felder, „Löschen“ als großer Knopf. „Duplizieren“ (weiterhin per Rechtsklick) und die Textformatierung (jetzt unter „Start“) sind dort entfallen.

### Behoben

- Tabellenlinien sind am Bildschirm scharf.
- Geht eine Tabelle über zwei Seiten, ist sie auf der ersten Seite unten geschlossen, am Bildschirm und im Druck.
- Seitenumbruch: Wird die leere Zeile nach einem Umbruch gelöscht, rutscht der Text nicht mehr zurück. Die Rücktaste am Seitenanfang und Entf am Ende der Zeile davor entfernen nur den Umbruch.
- Seitenumbruch funktioniert jetzt auch in Listen, auch beim Löschen von Seiten in der Seitenübersicht.
- Word-Dateien: Ein Listenpunkt mit Seitenumbruch erzeugt beim Öffnen keinen leeren Absatz mehr.
- Die Schreibmarke ist an einem Seitenumbruch nicht mehr seitenhoch und bleibt nicht mehr stehen.
- Eine Markierung in der letzten Zeile einer Seite ist nicht mehr zu hoch.
- Helles Farbschema: kein grauer Strich mehr quer über die Seite, und der Seitenrand läuft durchgehend.
- Formen: Der Text bleibt beim Schreiben an seinem Platz und springt nicht mehr nach oben; die gestrichelte Hilfslinie ist weg.
- Formen: Ein Klick außerhalb beendet das Schreiben. Linksbündig lässt sich ausdrücklich wählen.
- Formen: Eine verschobene Form springt nicht mehr kurz an die alte Stelle zurück.
- Word-Dateien: Textfelder mit unterschiedlich formatierten Wörtern behalten die Formatierung.

## 0.3.1 (31.12.2026)

- Update-Meldung: Gibt es eine neue Version, erscheint unten ein Hinweis mit „Jetzt aktualisieren“ (Windows-Setup und AppImage) oder „Download-Seite öffnen“ (Pakete). „Später“ blendet ihn aus.
- Vor dem Aktualisieren fragt Schreiber nach ungespeicherten Änderungen, weil es danach neu startet.

## 0.3.0 (30.12.2026)

- Fußnoten und Endnoten: über Referenzen einfügen (Strg+Alt+F und Strg+Alt+D), die Nummern zählen sich selbst. Zählweise (1, a, i …), Startwert und Neubeginn sind einstellbar, die Vorlagen „Fußnotentext“ und „Endnotentext“ lassen sich ändern. Fußnoten und Endnoten bleiben beim Öffnen und Speichern von Word-Dateien erhalten. Listen, Tabellen und Bilder innerhalb einer Note werden nicht übernommen.
- Seitenübersicht: Unter Ansicht (oder mit einem Klick auf die Seitenzahl unten) stehen alle Seiten als kleine Vorschauen. Ausgewählte Seiten lassen sich löschen.
- Formatvorlage ändern: neu aufgebaut, links ein großes Blatt mit Lineal, rechts die Einstellungen. Textfarbe mit denselben Farben wie im Menüband.
- Datei-Ansicht: Start mit den zuletzt verwendeten Dateien, Seitenvorschau beim Drucken und eine Wisch-Animation.
- Tabellen: Eine neue Zeile (auch mit Tab in der letzten Zelle) übernimmt die Eigenschaften der Zeile davor, samt Schrift.

## 0.2.1 (28.12.2026)

- Neues Logo: im Startmenü, in der Taskleiste und in der Titelleiste, in mehr Grössen für ein scharfes Bild.
- Arch Linux: Die Rechtschreibprüfung fehlte auf Rechnern ohne `hunspell`; das Paket verlangt es jetzt.

## 0.2.0 (27.12.2026)

- Beschriftungen und Abbildungsverzeichnis: Rechtsklick auf ein Bild → „Beschriftung einfügen …“ fragt Bezeichnung (Abbildung, Tabelle, Gleichung) und Text und setzt die Beschriftung unter das Bild, auch unter frei stehende Bilder. Die Zahl ist ein Feld (in Word `SEQ`) und zählt sich selbst. Unter Referenzen → „Abbildungsverzeichnis“ gibt es ein Verzeichnis, das sich mit den Beschriftungen aktualisiert, mit Seitenzahlen und Strg+Klick. Sein Reiter heißt „Abbildungsverzeichnis“. In Word wird es ein echtes `TOC \c`-Feld mit Lesezeichen.
- Frei verschiebbare Bilder: Im Reiter „Bild“ macht „Frei verschiebbar“ ein Bild zu einem Objekt, das man ziehen und in der Größe ändern kann („Im Text“ macht es wieder zum normalen Bild). Verankerte Bilder aus Word bleiben an ihrer Stelle stehen, mit Zuschnitt, und gehen beim Export als verankerte Bilder zurück.
- Formen und Textfelder: Formen können Text tragen (Doppelklick, Schrift, Größe, Farbe, Ausrichtung im Reiter „Form“). Textfelder aus Word kommen als Form mit Text an; ein Textfeld, das nur eine Beschriftung ist, wird ein Absatz unter dem Bild.
- Verweise: Lesezeichen und Verweise auf Stellen im Dokument bleiben aus Word erhalten (Strg+Klick springt). Querverweise (`REF`) sind anklickbar.
- Word-Import genauer: Tabellen behalten ihre äußeren Rahmen aus der Tabellenvorlage und haben die Zeilenhöhe wie in Word (Abstände der Tabellenvorlage), Tabulatoren, verschachtelte Tabellen ohne Rahmen und Titelbilder bleiben erhalten. Die Meldung „Nicht alles wurde übernommen“ nennt nur noch, was wirklich fehlt.
- Formatvorlagen: Kein Leerraum, Titel, Untertitel, Zitat, Intensives Zitat und Beschriftung, wie in Word. Die Galerie zeigt die wichtigsten, ein Pfeil öffnet alle. Die Vorlagen gehen mit Word-Namen in die .docx und werden beim Öffnen wiedererkannt.
- Neuer Reiter „Ansicht“: Lineal ein und aus, Gliederung, Zoom des Dokuments und die Größe der Programmoberfläche (80 bis 150 %). Der neue Standard der Oberfläche ist eine Stufe kleiner als bisher, das Dokument startet mit 125 %.
- Datei-Ansicht: „Zurück“ ist ein Knopf mit Pfeil, Optionen und Informationen stehen unten, die Seitenleiste läuft oben weich aus.
- Installation: Setups für Windows (.exe), Debian und Ubuntu (.deb), Fedora (.rpm), Arch Linux (Paket und PKGBUILD) und als AppImage; Anleitung in `docs/LINUX.md`.
- Updates: Unter Datei → Optionen → Updates sucht Schreiber nach einer neuen Version (nach dem Start und alle paar Stunden, abschaltbar) und installiert sie nach Bestätigung, mit geprüfter Signatur. Das gilt für das Windows-Setup und das AppImage; bei Paketen der Distribution weist Schreiber auf die neue Version hin, installiert wird sie mit apt, dnf oder pacman. Ein Hinweis in der Statusleiste zeigt, dass es ein Update gibt.
