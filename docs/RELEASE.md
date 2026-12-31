# Release-Anleitung

Ein Release entsteht aus einem Git-Tag. GitHub Actions baut dann die Installer für alle Systeme und legt ein Release als **Entwurf** an. Du prüfst die Dateien und veröffentlichst es.

| System | Datei im Release | Gebaut auf |
|---|---|---|
| Windows 10/11 | `Schreiber_<version>_x64-setup.exe` | `windows-latest` |
| Debian, Ubuntu, Mint, Pop!_OS | `Schreiber_<version>_amd64.deb` | `ubuntu-22.04` |
| Fedora, openSUSE | `Schreiber-<version>-1.x86_64.rpm` | `ubuntu-22.04` |
| Jede Distribution | `Schreiber_<version>_amd64.AppImage` | `ubuntu-22.04` |
| Arch Linux, Manjaro, EndeavourOS | `schreiber-<version>-1-x86_64.pkg.tar.zst` | `archlinux` (Container) |

Wie jemand sie installiert: [LINUX.md](LINUX.md) und [WINDOWS.md](WINDOWS.md). macOS gibt es nicht (siehe unten).

Dazu kommen `latest.json` und die `.sig`-Dateien für die automatischen Updates (siehe unten).

> **Das Repository muss öffentlich sein**, wenn andere die Dateien herunterladen oder Schreiber sich selbst aktualisieren soll. Die App liest `https://github.com/dreipac/Schreiber/releases/latest/download/latest.json` ohne Anmeldung; bei einem privaten Repository bekommt sie dort „nicht gefunden“, und auch Linux-Nutzer ohne Zugang zum Repository kommen nicht an die Pakete.

## Einmalig einrichten: Update-Schlüssel

Updates sind mit einem eigenen Schlüsselpaar signiert. Schreiber prüft die Signatur mit dem öffentlichen Schlüssel aus `src-tauri/tauri.conf.json` (`plugins.updater.pubkey`) und lehnt ein Update ohne passende Signatur ab.

Der private Schlüssel liegt **nicht** im Repository. Er wurde mit `npx tauri signer generate` erzeugt und liegt auf dem Entwicklungsrechner:

| Datei | Inhalt |
|---|---|
| `~/.tauri/schreiber.key` | privater Schlüssel |
| `~/.tauri/schreiber.key.password.txt` | Passwort dazu |
| `~/.tauri/schreiber.key.pub` | öffentlicher Schlüssel (steht schon in `tauri.conf.json`) |

Auf GitHub unter *Settings → Secrets and variables → Actions* zwei Secrets anlegen:

| Secret | Wert |
|---|---|
| `TAURI_SIGNING_PRIVATE_KEY` | kompletter Inhalt von `schreiber.key` |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Inhalt von `schreiber.key.password.txt` |

> **Den privaten Schlüssel sichern** (Passwortmanager, zweiter Datenträger). Geht er verloren, kann keine installierte Schreiber-Version mehr aktualisiert werden: alle müssten einmal von Hand neu installieren. Wird er öffentlich, muss er ersetzt werden (neues Paar erzeugen, `pubkey` ändern, neue Version von Hand verteilen).

Ohne diese Secrets bricht ein Release (Tag) sofort ab. Ein Probebau (*Run workflow*) läuft auch ohne: dann entsteht das Setup ohne Signatur für Updates.

Wer Schreiber selbst baut, braucht den Schlüssel nicht: `npm run tauri build` erzeugt nur das Setup. Mit Schlüssel und `--config src-tauri/tauri.release.conf.json` entsteht dazu die Signatur.

## Wie sich Schreiber aktualisiert

- **Windows (Setup) und AppImage:** Unter *Datei → Optionen → Updates* sucht Schreiber nach einer neuen Version (nach dem Start und danach alle paar Stunden; abschaltbar), lädt sie, prüft die Signatur und installiert sie. Ein Hinweis „Version … verfügbar“ erscheint als Meldung über der Statusleiste (mit „Jetzt aktualisieren“) und in der Statusleiste selbst.
- **Pakete (deb, rpm, Arch):** Schreiber findet die neue Version und verweist auf die Download-Seite. Installiert wird sie über den Paketmanager (`apt`, `dnf`, `pacman`), wie beim ersten Mal. Ein Paket von der Distribution aktualisiert Schreiber nicht selbst.

## Ein Release mit einem Befehl

Auf `main`, ohne offene Änderungen:

```bash
npm run release minor                 # patch, minor, major oder eine Version wie 0.3.0
npm run release -- minor --dry-run    # zeigt nur, was passieren würde
```

Das Skript (`scripts/release.mjs`) prüft zuerst alles: Branch `main`, keine offenen Änderungen, Stand von GitHub, freier Tag. Es zeigt den Plan samt Changelog-Eintrag und fragt nach. Dann baut es das Frontend, führt Frontend- und Backend-Tests aus, setzt die Version überall (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `packaging/arch/PKGBUILD`), ergänzt den Changelog, committet, setzt den Tag `v<version>` und pusht `main` und den Tag gemeinsam.

Gibt es für die Version noch keinen Eintrag in `CHANGELOG.md`, entsteht einer aus den Commit-Titeln seit dem letzten Release. Soll er besser formuliert sein, trage ihn vorher unter `## <version>` ein und committe ihn: Das Skript übernimmt ihn dann unverändert, und er ist auch der Text des Releases auf GitHub.

Optionen: `--dry-run` (nichts verändern), `--yes` (ohne Rückfrage), `--skip-checks` (Build und Tests überspringen; die CI testet vor dem Bauen trotzdem).

## Ein Release von Hand veröffentlichen

1. Version erhöhen (setzt alle Dateien gemeinsam; `tauri.conf.json` liest sie aus `package.json`):
   ```bash
   npm run version:set 0.3.0
   ```
2. `CHANGELOG.md` ergänzen (`## 0.3.0 (TT.MM.JJJJ)`).
3. Committen, Tag setzen und pushen:
   ```bash
   git commit -am "Version 0.3.0"
   git tag v0.3.0
   git push origin main v0.3.0
   ```
4. Der Workflow **Release** (`.github/workflows/release.yml`) prüft Secret und Version, legt das Release als Entwurf an, testet und baut je System, hängt die Dateien und zuletzt `latest.json` an.
5. Auf GitHub unter *Releases* den Entwurf öffnen, die Dateien auf einem sauberen Konto ausprobieren, danach *Publish release*. Erst ein veröffentlichtes Release sehen die Updater: `…/releases/latest/download/latest.json` gilt nur für veröffentlichte Releases.

## Probebau ohne Release

*Actions → Release → Run workflow* baut alles, legt aber kein Release an: Die Dateien hängen am Lauf unter „Artifacts“. So lässt sich vor einem Release prüfen, dass Windows, Linux und Arch bauen.

## Vor jedem Release prüfen

- [ ] Auf Windows: Setup installieren, ein Word-Dokument öffnen, bearbeiten, als `.docx` speichern und in Word ansehen.
- [ ] Auf Ubuntu/Debian: `.deb` installieren (`sudo apt install ./Schreiber_….deb`), starten, ein Dokument öffnen und als PDF exportieren, Drucken (Strg+P).
- [ ] Auf Arch: Paket installieren (`sudo pacman -U schreiber-….pkg.tar.zst`), starten, „Öffnen mit“ für `.docx`.
- [ ] Rechtschreibung zeigt Striche (Wörterbücher Deutsch (Schweiz) und Englisch sind im Programm).
- [ ] In Word geöffnete Dateien aus dem Export sehen so aus wie im Editor.
- [ ] Update von der **vorigen** Version aus: *Datei → Optionen → Updates → Nach Updates suchen* findet die neue Version, lädt und installiert sie (Windows-Setup und AppImage).

## Was nicht dabei ist

- **Signierte Installer.** Das Windows-Setup ist nicht signiert (SmartScreen warnt: „Weitere Informationen“ → „Trotzdem ausführen“). Mit einem Code-Signing-Zertifikat ließe es sich signieren (siehe Wissenszentrum `docs/RELEASE.md`).
- **macOS.** Tauri kann es, aber Schreiber hat dafür weder Drucken/PDF (nur WebKitGTK und WebView2 sind angebunden) noch Signatur und Notarisierung (Apple-Entwicklerkonto). Nicht geplant.
- **ARM (Raspberry Pi, Apple-Chips unter Linux).** Gebaut wird nur für x86_64.
- **AUR.** Das `PKGBUILD` ist so geschrieben, dass es auch dort funktioniert (`packaging/arch/PKGBUILD` holt den Quelltext des Tags). Solange das Repository privat ist, geht das nicht; dann gilt das Paket aus dem Release.

## Fehlersuche

- **Der Lauf bricht bei „Version und Tag vergleichen“ ab:** Tag und `package.json` stimmen nicht überein. `node scripts/version.mjs` zeigt, wo.
- **Der Arch-Bau schlägt fehl:** Meist hat sich Arch weiterentwickelt (neue Rust- oder WebKit-Version). Den Lauf öffnen, die Meldung ansehen; lokal nachstellen: `docker run --rm -it -v "$PWD":/src archlinux:base-devel` und die Schritte aus dem Workflow.
- **Dateien fehlen am Release:** Der Entwurf wurde schon veröffentlicht oder gelöscht, bevor alle Jobs fertig waren. Den Lauf erneut starten (*Re-run jobs*); vorhandene Dateien werden überschrieben.
