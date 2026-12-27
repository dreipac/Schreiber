# Mitgelieferte Wörterbücher

| Datei | Herkunft | Lizenz |
|---|---|---|
| `de_CH.*` | igerman98 von Björn Jacke, Paket `dictionary-de-ch` 3.0.0 (registry.npmjs.org) | GPL 2 oder 3 (`LICENSE-de_CH.txt`, Text in `GPL-3.0.txt`) |
| `en_US.*` | SCOWL, Paket `dictionary-en` 4.0.0 (registry.npmjs.org) | MIT und BSD (`LICENSE-en_US.txt`) |

Die Dateien sind nur umbenannt, mit einer Ausnahme: Das Paket `dictionary-de-ch` enthält die deutsche Schreibweise. Für die Schweiz ersetzt `scripts/dictionary-de-ch.py` jedes „ß“ durch „ss“ (Stand 2026-12-27); `en_US.*` ist unverändert. Sie werden ins Programm eingebettet (`src/dictionaries.rs`) und beim Start in
den Datenordner gelegt. Die Wörterbücher sind eigenständige Werke mit ihrer Lizenz; wer Schreiber weitergibt, gibt diese
Texte mit.
