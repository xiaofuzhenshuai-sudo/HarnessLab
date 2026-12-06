"""Sales transforms. Monetary values use integer cents at all stage boundaries."""
import csv, json
from collections import Counter
from datetime import datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from pathlib import Path
from docx import Document
from formats import table_rows

FIELDS = ["order_id", "date", "region", "net_cents"]

def collect_sales(inputs):
    kept, seen = [], set()
    rejected = dict(cancelled=0, duplicate=0, invalid=0, refunded=0)
    for path in sorted(inputs.iterdir()):
        if path.suffix.lower() not in (".csv", ".xlsx"):
            continue
        _, rows = table_rows(path)
        for row in rows:
            try:
                status = row["status"].lower()
                if status == "cancelled":
                    rejected["cancelled"] += 1
                    continue
                key = row["order_id"]
                region = row["region"]
                if not key or not region or status not in ("paid", "refunded"):
                    raise ValueError("invalid fields")
                date = datetime.strptime(row["date"].replace("/", "-"), "%Y-%m-%d").date().isoformat()
                amount = Decimal(row["amount"])
                if not amount.is_finite() or not 0 <= amount <= 10**9:
                    raise ValueError("invalid amount")
                cents = int((amount * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
            except (KeyError, ValueError, InvalidOperation):
                rejected["invalid"] += 1
                continue
            if key in seen:
                rejected["duplicate"] += 1
                continue
            seen.add(key)
            if status == "refunded":
                rejected["refunded"] += 1
                cents = -cents
            kept.append(dict(order_id=key, date=date, region=region, net_cents=cents))
    return kept, rejected

def clean_sales(inputs, output):
    rows, _ = collect_sales(inputs)
    with (output/"cleaned.csv").open("w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, fieldnames=FIELDS)
        writer.writeheader()
        writer.writerows(rows)

def summarize_sales(inputs, artifacts, output):
    with (artifacts/"cleaned.csv").open(encoding="utf-8", newline="") as file:
        rows = list(csv.DictReader(file))
    groups = Counter()
    for row in rows:
        groups[row["region"]] += int(row["net_cents"])
    _, anomalies = collect_sales(inputs)
    summary = dict(order_count=len(rows), net_cents=sum(groups.values()), by_region=dict(groups),
                   top_region=min(groups, key=lambda k: (-groups[k], k)) if groups else None,
                   anomalies=anomalies)
    (output/"summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2))

def write_sales_report(artifacts, output):
    summary = json.loads((artifacts/"summary.json").read_text())
    report = Document()
    report.add_heading("销售核对报告", 0)
    report.add_paragraph("金额单位为分；退款订单以负数计入地区净额。")
    sections = [("核心指标", [(k, summary[k]) for k in ("order_count","net_cents","top_region")]),
                ("地区净额", sorted(summary["by_region"].items())),
                ("异常处理", list(summary["anomalies"].items()))]
    for title, values in sections:
        report.add_heading(title, 1)
        table = report.add_table(rows=0, cols=2)
        table.style = "Light Shading Accent 1"
        for name, value in values:
            a, b = table.add_row().cells
            a.text, b.text = name, str(value if value is not None else "N/A")
    report.save(output/"report.docx")

