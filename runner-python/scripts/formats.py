"""Bounded, read-only decoding for the supported local file formats."""
import csv
from datetime import datetime
from pathlib import Path
from zipfile import ZipFile
from docx import Document
from openpyxl import load_workbook

def check_archive(path):
    with ZipFile(path) as source:
        entries = source.infolist()
        if len(entries) > 512 or sum(x.file_size for x in entries) > 32 * 1024**2:
            raise ValueError("OFFICE_SIZE_LIMIT")
        if any(x.flag_bits & 1 for x in entries):
            raise ValueError("ENCRYPTED_DOCUMENT")

def file_id(directory, name):
    if not name or Path(name).name != name or name.startswith(".") or ":" in name or "\\" in name:
        raise ValueError("INVALID_FILE_ID")
    path = directory / name
    if path.is_symlink() or not path.is_file():
        raise ValueError("UNKNOWN_FILE")
    return path

def table_rows(path):
    def collect(rows):
        columns = [str(value).strip() for value in next(rows, [])]
        if not columns or len(columns) > 64 or len(columns) != len(set(columns)):
            raise ValueError("INVALID_HEADER")
        result = []
        for index, values in enumerate(rows):
            if index >= 20000 or len(values) > 64:
                raise ValueError("TABLE_LIMIT")
            result.append({k: (v.isoformat()[:10] if isinstance(v, datetime) else str(v or "").strip())
                           if v != 0 else "0" for k, v in zip(columns, values)})
        return columns, result
    if path.suffix.lower() == ".csv":
        with path.open(encoding="utf-8-sig", newline="") as source:
            return collect(csv.reader(source))
    if path.suffix.lower() == ".xlsx":
        check_archive(path)
        book = load_workbook(path, read_only=True, data_only=True)
        try:
            return collect(iter(book.active.values))
        finally:
            book.close()
    raise ValueError("UNSUPPORTED_TABLE")

def paragraphs(path):
    if path.suffix.lower() == ".docx":
        check_archive(path)
        lines = [p.text for p in Document(path).paragraphs]
    elif path.suffix.lower() in (".md", ".txt"):
        lines = path.read_text(encoding="utf-8-sig").splitlines()
    else:
        raise ValueError("UNSUPPORTED_DOCUMENT")
    if len(lines) > 20000:
        raise ValueError("DOCUMENT_LIMIT")
    return [(n, line) for n, line in enumerate(lines, 1) if line.strip()]

