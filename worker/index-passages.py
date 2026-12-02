#!/usr/bin/env python3
"""
Membuat SQL yang memasukkan teks tiap halaman PDF resmi (dokumen/*.pdf) ke tabel `passages`.

  pip install pypdf
  python3 worker/index-passages.py > worker/passages.sql
  cd worker && npx wrangler d1 execute sapa-upi-kb --remote --file=passages.sql

Tabel `passages` (FTS5) dipakai Worker sebagai jalur RAG kedua: kalau tidak ada topik kurasi yang cocok,
halaman dokumen yang paling cocok dengan pertanyaan dijadikan konteks untuk Gemini. Menjalankan ulang aman:
baris lama tiap dokumen dihapus dulu. Halaman tanpa teks (gambar pindaian) dilewati.
"""

import json
import re
import subprocess
import sys
from pathlib import Path

try:
    from pypdf import PdfReader
except ImportError:
    sys.exit("pypdf belum terpasang: pip install pypdf")

ROOT = Path(__file__).resolve().parent.parent
MIN_CHARS = 60  # halaman dengan teks lebih pendek dari ini dianggap gambar atau halaman kosong
MAX_CHARS = 8000

# Katalog dokumen dibaca dari data/sources.js supaya id-nya sama dengan tabel documents.
CATALOG_JS = (
    "import('./data/sources.js').then(m=>{const o={};"
    "for(const [id,d] of Object.entries(m.documents)){"
    "if(/\\.pdf$/i.test(d.file)&&!id.startsWith('template-'))o[id]=d.file.replace(/^\\.\\//,'');}"
    "console.log(JSON.stringify(o))})"
)


def catalog():
    out = subprocess.run(["node", "-e", CATALOG_JS], cwd=ROOT, capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def clean(text):
    text = text.replace("\x00", " ")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\s*\n\s*", " ", text)
    return text.strip()[:MAX_CHARS]


def q(value):
    return "'" + str(value).replace("'", "''") + "'"


def main():
    docs = catalog()
    print("-- Dihasilkan oleh worker/index-passages.py; jangan diedit manual.")
    total = pages_ok = 0
    for doc_id, file in docs.items():
        reader = PdfReader(ROOT / file)
        rows = []
        for number, page in enumerate(reader.pages, start=1):
            text = clean(page.extract_text() or "")
            if len(text) >= MIN_CHARS:
                rows.append((number, text))
        total += len(reader.pages)
        pages_ok += len(rows)
        print(f"\n-- {doc_id}: {len(rows)} dari {len(reader.pages)} halaman memuat teks")
        print(f"DELETE FROM passages WHERE document_id = {q(doc_id)};")
        for number, text in rows:
            print(f"INSERT INTO passages (body, document_id, page) VALUES ({q(text)}, {q(doc_id)}, {number});")
    print(f"\n-- Total: {pages_ok} dari {total} halaman", file=sys.stderr)


if __name__ == "__main__":
    main()
