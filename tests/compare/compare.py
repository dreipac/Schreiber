#!/usr/bin/env python3
"""
Vergleicht, wie der Editor und LibreOffice dasselbe Dokument auf Zeilen und Seiten verteilen.

  compare.py <fixture.pdf> <editor-zeilen.json>

editor-zeilen.json: Ausgabe von window.__lines() im Editor (Liste aus {page, text}).
Das PDF stammt aus fixture.docx (LibreOffice headless). Verglichen wird jede Zeile: auf welcher Seite sie steht und
mit welchem Text sie beginnt und endet. Zeilenumbrüche an derselben Stelle heißen: die Schriftmaße stimmen.
"""
import json
import re
import subprocess
import sys

MARKER = re.compile(r"^(?:[•●○■▪o]|\d+\.|[a-z]\.|[ivx]+\.)\s+")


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

    # Aufzählungszeichen stehen im PDF als Text, im Editor nicht
    for l in pdf:
        l["text"] = strip_marker(l["text"])

    print(f"Seiten: Editor {editor_pages}, LibreOffice {pdf_pages}")
    print(f"Zeilen: Editor {len(editor)}, LibreOffice {len(pdf)}")

    same_text = same_page = 0
    first_diff = None
    for i, (e, p) in enumerate(zip(editor, pdf)):
        et, pt = norm(e["text"]), norm(p["text"])
        if et == pt:
            same_text += 1
        elif first_diff is None:
            first_diff = (i, e, p)
        if e["page"] == p["page"]:
            same_page += 1
    n = min(len(editor), len(pdf))
    print(f"Gleicher Zeilentext: {same_text} von {n}")
    print(f"Gleiche Seite:       {same_page} von {n}")
    if first_diff:
        i, e, p = first_diff
        print(f"\nErste Abweichung bei Zeile {i + 1}:")
        print(f"  Editor      (Seite {e['page']}): {e['text']}")
        print(f"  LibreOffice (Seite {p['page']}): {p['text']}")
    ok = editor_pages == pdf_pages and len(editor) == len(pdf) and same_text == n and same_page == n
    print("\nERGEBNIS:", "identisch" if ok else "Abweichungen")
    sys.exit(0 if ok else 1)


main()
