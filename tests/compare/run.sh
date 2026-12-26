#!/usr/bin/env bash
# Vergleichstest: .docx-Export gegen den Editor.
#
#   1. fixture.docx aus tests/compare/fixture.json bauen
#   2. LibreOffice (headless) macht daraus ein PDF
#   3. Der Editor liefert seine Zeilen: im Browser (npm run dev) in der Konsole `await __compareLines()`; das lädt
#      editor-lines.json herunter. Die Datei nach tests/compare/ legen (oder den Pfad als Argument übergeben).
#   4. compare.py vergleicht Zeile für Zeile: Seitenzahl, Seite und Text jeder Zeile
#
# Voraussetzungen (Arch): libreoffice-fresh ttf-carlito ttf-liberation ttf-caladea poppler
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT="${COMPARE_OUT:-/tmp/schreiber-compare}"
LINES="${1:-tests/compare/editor-lines.json}"

COMPARE_OUT="$OUT" npx vitest run src/export/compare.test.ts >/dev/null
soffice --headless --convert-to pdf --outdir "$OUT" "$OUT/fixture.docx" >/dev/null 2>&1
python3 tests/compare/compare.py "$OUT/fixture.pdf" "$LINES"
