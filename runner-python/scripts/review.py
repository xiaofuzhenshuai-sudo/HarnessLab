"""Merge structured meeting records while preserving every original citation."""
import json, hashlib
from pathlib import Path
from formats import paragraphs

def merge_items(inputs, output):
    records = {}
    for path in sorted(inputs.iterdir()):
        if path.suffix.lower() not in (".txt", ".md", ".docx"):
            continue
        for number, line in paragraphs(path):
            if not line.strip().startswith("事项："):
                continue
            parts = line.strip()[3:].split(" | ")
            if len(parts) != 3 or not parts[0].strip():
                raise ValueError("INVALID_MINUTES_RECORD")
            task, owner, due = [s.strip() for s in parts]
            record = records.setdefault(task, dict(task=task, owners=[], due_dates=[], sources=[]))
            for field, value in [("owners", owner), ("due_dates", due)]:
                if value not in ("", "待定", "?") and value not in record[field]:
                    record[field].append(value)
            record["sources"].append(dict(file=path.name, position=number))
    for item in records.values():
        item["conflict"] = len(item["owners"]) > 1 or len(item["due_dates"]) > 1
        item["missing"] = [key for key in ("owners", "due_dates") if not item[key]]
    (output/"action_items.json").write_text(json.dumps(list(records.values()), ensure_ascii=False, indent=2))

def write_review(artifacts, output):
    records = json.loads((artifacts/"action_items.json").read_text())
    lines = ["# 会议行动清单", ""]
    for item in records:
        sources = ", ".join(f"{s['file']}#{s['position']}" for s in item["sources"])
        owners = ", ".join(item["owners"]) or "待定"
        dates = ", ".join(item["due_dates"]) or "待定"
        lines.append(f"- {item['task']} ｜ {owners} ｜ {dates} ｜ {'有冲突' if item['conflict'] else '无冲突'} ｜ {sources}")
    (output/"report.md").write_text("\n".join(lines)+"\n")

def assemble_manifest(inputs, artifacts, output):
    def hashes(paths):
        return {path.name:hashlib.sha256(path.read_bytes()).hexdigest() for path in paths}
    stages = ["cleaned.csv","summary.json","report.docx","action_items.json","report.md"]
    sales = json.loads((artifacts/"summary.json").read_text())
    tasks = json.loads((artifacts/"action_items.json").read_text())
    result = dict(inputs=hashes(sorted(inputs.iterdir())), stages=hashes(artifacts/n for n in stages),
                  orders=sales["order_count"], net_cents=sales["net_cents"], items=len(tasks))
    (output/"manifest.json").write_text(json.dumps(result, ensure_ascii=False, indent=2))

