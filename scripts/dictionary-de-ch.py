#!/usr/bin/env python3
"""Macht aus dem Wörterbuch des Pakets dictionary-de-ch ein schweizerisches: "ß" wird zu "ss".

Das Paket (3.0.0, aus igerman98) enthält die deutsche Schreibweise und unterstreicht "Strasse". Aufruf:

    python3 -I scripts/dictionary-de-ch.py ORDNER-DES-PAKETS src-tauri/dictionaries
"""
import pathlib
import re
import sys

source, target = map(pathlib.Path, sys.argv[1:3])
NOTE = "# Geändert für Schreiber (2026-12-27): ß zu ss, siehe scripts/dictionary-de-ch.py\n"


def affix(line: str) -> str:
    # Was Vorschläge macht und was als Teil eines Wortes gilt, kennt "ß" weiter: Wer es tippt, bekommt "ss" angeboten
    if line.startswith(("REP ", "WORDCHARS ", "#")):
        return line
    if line.startswith("TRY "):
        return line.replace("ß", "")
    # In Zeichenklassen fällt "ß" weg (das "ss" am Wortende deckt das "s" ab), sonst wird es zu "ss"
    line = re.sub(r"\[[^\]]*\]", lambda m: m.group().replace("ß", ""), line)
    return line.replace("ß", "ss")


aff = (source / "index.aff").read_text(encoding="utf-8").splitlines(keepends=True)
(target / "de_CH.aff").write_text(NOTE + "".join(map(affix, aff)), encoding="utf-8")
dic = (source / "index.dic").read_text(encoding="utf-8")
(target / "de_CH.dic").write_text(dic.replace("ß", "ss"), encoding="utf-8")
