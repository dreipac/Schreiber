# Schreiber unter Windows

Stand: Für Windows angepasst, aber dort noch nie gebaut und nicht ausprobiert. Geprüft ist unter Linux nur, dass sich die Aufrufe an WebView2 (`src-tauri/src/webview2.rs`, `desktop_windows.rs`) für Windows übersetzen lassen.

## Setup von GitHub holen

GitHub baut das Setup selbst (`.github/workflows/release.yml`):

- **Veröffentlichtes Release:** Im Repository unter „Releases“ bei der gewünschten Version `Schreiber_<version>_x64-setup.exe` herunterladen und starten.
- **Probebau:** „Actions“ → „Release“ → „Run workflow“. Wenn der Lauf fertig ist, ihn öffnen und unter „Artifacts“ „Schreiber-Windows“ herunterladen, die ZIP-Datei entpacken und das Setup starten.

Wie ein Release entsteht: [RELEASE.md](RELEASE.md). Linux: [LINUX.md](LINUX.md).

## Selbst bauen (nur, wenn nicht über GitHub)

Einmalig auf dem Windows-Rechner einrichten:

1. [Node.js](https://nodejs.org) (LTS)
2. [Rust](https://rustup.rs), mindestens 1.89
3. [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) mit „Desktopentwicklung mit C++“

Dann im Ordner des Projekts:

```
npm install
npm run tauri build
```

Das Setup-Programm liegt danach unter `src-tauri\target\release\bundle\nsis\`. Wer Schreiber nur benutzt, braucht nur dieses Setup. Fehlt WebView2 (bei Windows 11 ist es dabei), lädt das Setup es aus dem Internet nach.

Das Setup ist nicht signiert. Windows warnt deshalb beim Start („Der Computer wurde durch Windows geschützt“); über „Weitere Informationen“ → „Trotzdem ausführen“ geht es weiter.

## Was beim ersten Test zu prüfen ist

- Fenster: verschieben, Größe ändern, minimieren, maximieren, schließen; runde Ecken.
- **PDF:** Datei → Exportieren → Als PDF, hoch und quer. Gleich viele Seiten wie im Editor, keine leeren Blätter, keine weißen Ränder dazu, Farben und Markierungen vorhanden.
- **Drucken:** Strg+P öffnet den Druckdialog von Windows. Mit „Microsoft Print to PDF“ lässt es sich ohne Drucker prüfen. Auch abbrechen und danach weiterschreiben.
- Rechtschreibung: falsche Wörter unterstrichen, Vorschläge mit Rechtsklick. Welche Sprachen es gibt, bestimmt Windows.
- Rechtsklick: kein „Neu laden“, „Zurück“ oder „Drucken“. F5 und Strg+R tun nichts.
- Eine Word-Datei öffnen, speichern und in Word ansehen.
- Zwei Fenster offen haben: Das zweite bietet nicht die Arbeit des ersten als „nach Absturz übrig“ an.

## Was unter Windows fehlt

- `.docx` und `.schreiber` sind nicht mit Schreiber verknüpft („Öffnen mit“ über die Programmwahl geht). Die Verknüpfung im Setup würde Word als Standard verdrängen können und ist deshalb weggelassen.
