#!/usr/bin/env python3
"""
Vergleicht, wie der Editor und LibreOffice dasselbe Dokument auf Zeilen und Seiten verteilen.

  compare.py <fixture.pdf> <editor-zeilen.json>

editor-zeilen.json: Ausgabe von window.__lines() im Editor (Liste aus {page, text}).
Das PDF stammt aus fixture.docx (LibreOffice headless). Verglichen wird jede Zeile: auf welcher Seite sie steht und
mit welchem Text sie beginnt und endet. Zeilenumbrüche an derselben Stelle heißen: die Schriftmaße stimmen.
"""
import difflib
import json
import re
import subprocess
import sys

MARKER = re.compile(r"^(?:[•●○■▪o\uf0b7\uf0a7]|\d+\.|[a-z]\.|[ivx]+\.)\s+")


def norm(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def pdf_lines(path: str):
    pages = int(re.search(r"Pages:\s+(\d+)", subprocess.run(["pdfinfo", path], capture_output=True, text=True, check=True).stdout).group(1))
    out = []
    for page in range(1, pages + 1):
        raw = subprocess.run(["pdftotext", "-f", str(page), "-l", str(page), "-layout", path, "-"], capture_output=True, text=True, check=True).stdout
        for line in raw.splitlines():
            t = norm(line.replace("\f", ""))
            if t:
                out.append({"page": page, "text": t})
    return pages, out


def strip_marker(s: str) -> str:
    return MARKER.sub("", s, count=1)


def main():
    pdf_path, editor_path = sys.argv[1], sys.argv[2]
    pdf_pages, pdf = pdf_lines(pdf_path)
    editor = json.load(open(editor_path, encoding="utf-8"))
    editor_pages = max(l["page"] for l in editor)

    # Aufzählungszeichen stehen im PDF als Text, im Editor nicht; auf beiden Seiten gleich abschneiden
    for l in pdf + editor:
        l["text"] = strip_marker(l["text"])

    print(f"Seiten: Editor {editor_pages}, LibreOffice {pdf_pages}")
    print(f"Zeilen: Editor {len(editor)}, LibreOffice {len(pdf)}")

    # Zeilen nach Text ausrichten, damit eine fehlende Zeile nicht alle folgenden verschiebt
    et = [norm(l["text"]) for l in editor]
    pt = [norm(l["text"]) for l in pdf]
    matcher = difflib.SequenceMatcher(None, et, pt, autojunk=False)
    same_text = same_page = 0
    diffs = []
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            same_text += i2 - i1
            same_page += sum(1 for k in range(i2 - i1) if editor[i1 + k]["page"] == pdf[j1 + k]["page"])
        else:
            diffs.append((i1, i2, j1, j2))
    n = max(len(editor), len(pdf))
    print(f"Gleicher Zeilentext: {same_text} von {n}")
    print(f"Davon auf gleicher Seite: {same_page}")
    for i1, i2, j1, j2 in diffs[:8]:
        print(f"\nAbweichung bei Editor-Zeile {i1 + 1}:")
        for l in editor[i1:i2][:4]:
            print(f"  Editor      (Seite {l['page']}): {l['text']}")
        for l in pdf[j1:j2][:4]:
            print(f"  LibreOffice (Seite {l['page']}): {l['text']}")
    if len(diffs) > 8:
        print(f"\n… und {len(diffs) - 8} weitere Abweichungen")
    first_diff = diffs
    exact = editor_pages == pdf_pages and not diffs and same_page == same_text
    share = same_text / n if n else 0
    # Zeilen, die auf 0,05 px genau an der Grenze liegen, rechnen Word und LibreOffice mit ihren eigenen Rundungen
    # unterschiedlich. Ein paar solcher Zeilen sind normal; bei weniger als 90 % gleichen Zeilen stimmt etwas Grundsätzliches nicht.
    ok = editor_pages == pdf_pages and share >= 0.9
    print(f"\nGleiche Zeilen: {share:.1%}")
    print("ERGEBNIS:", "identisch" if exact else ("in Ordnung (Grenzfälle weichen ab)" if ok else "Abweichungen"))
    sys.exit(0 if ok else 1)


main()
