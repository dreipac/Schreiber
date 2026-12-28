#!/usr/bin/env python3
"""Schreibt eine kleine Word-Datei für den Pakettest (scripts/pakettest.sh)."""
import sys
import zipfile

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
FILES = {
    "[Content_Types].xml": '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    '<Default Extension="xml" ContentType="application/xml"/>'
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    "_rels/.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    "word/document.xml": f'<w:document xmlns:w="{W}"><w:body>'
    "<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Pakettest</w:t></w:r></w:p>"
    "<w:p><w:r><w:t>Grüße aus der Word-Datei: ä ö ü é.</w:t></w:r></w:p>"
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1134" w:left="1417"/></w:sectPr></w:body></w:document>',
}

with zipfile.ZipFile(sys.argv[1], "w") as out:
    for name, text in FILES.items():
        out.writestr(name, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + text)
