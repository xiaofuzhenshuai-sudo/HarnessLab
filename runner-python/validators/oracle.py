"""A separate evaluator derives expectations from read-only sources.
Only low-level parsers are shared with the producer. No production transforms are imported.
"""
import csv, hashlib, json, re
from collections import defaultdict
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from docx import Document
from formats import check_archive, paragraphs, table_rows

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def sales_truth(inputs):
    orders = {}
    counts = {s:0 for s in ("cancelled","invalid","duplicate","refunded")}
    for source in sorted(inputs.iterdir()):
        if source.suffix.lower() not in (".xlsx",".csv"):
            continue
        for r in table_rows(source)[1]:
            kind = r.get("status","").lower()
            if kind == "cancelled":
                counts["cancelled"] += 1
                continue
            try:
                assert kind in {"paid","refunded"} and r["order_id"] and r["region"]
                year, month, day = re.split("[-/]", r["date"])
                normalized = date(int(year), int(month), int(day)).isoformat()
                assert len(year)==4
                value = Decimal(r["amount"])
                assert value.is_finite() and Decimal(0) <= value <= Decimal(1000000000)
                cents = int(value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP) * 100)
            except (KeyError, AssertionError, ValueError, ArithmeticError):
                counts["invalid"] += 1
                continue
            key = r["order_id"]
            if key in orders:
                counts["duplicate"] += 1
                continue
            counts["refunded"] += kind == "refunded"
            orders[key] = dict(date=normalized,region=r["region"],order_id=key,
                               net_cents=str(cents if kind=="paid" else -cents))
    groups = defaultdict(int)
    for order in orders.values():
        groups[order["region"]] += int(order["net_cents"])
    ranking = sorted(groups.items(), key=lambda item:(-item[1],item[0]))
    return list(orders.values()), dict(net_cents=sum(groups.values()),order_count=len(orders),
           by_region=dict(groups),anomalies=counts,top_region=ranking[0][0] if ranking else None)

def review_truth(inputs):
    facts = defaultdict(list)
    for source in sorted(inputs.iterdir()):
        if source.suffix.lower() not in (".txt",".md",".docx"):
            continue
        for n, text in paragraphs(source):
            stripped = text.strip()
            if stripped.startswith("事项："):
                task, owner, due = stripped.removeprefix("事项：").split(" | ")
                facts[task.strip()].append((owner.strip(),due.strip(),source.name,n))
    result = []
    for task, rows in facts.items():
        def distinct(index):
            return list(dict.fromkeys(r[index] for r in rows if r[index] not in ("待定","?","")))
        owners, dates = distinct(0),distinct(1)
        result.append(dict(task=task,owners=owners,due_dates=dates,
            missing=[n for n,v in [("owners",owners),("due_dates",dates)] if not v],
            conflict=max(len(owners),len(dates))>1,sources=[dict(file=r[2],position=r[3]) for r in rows]))
    return result

def validate(kind, inputs, artifacts):
    checks, hashes = [], []
    def check(name, actual, expected):
        matches = json.dumps(actual,sort_keys=True) == json.dumps(expected,sort_keys=True)
        checks.append(dict(name=name,passed=matches))
    def read(name):
        return json.loads((artifacts/name).read_text(encoding="utf-8"))
    if kind not in ("sales","review","combined"):
        raise ValueError("UNKNOWN_VALIDATOR")
    sales = ["cleaned.csv","summary.json","report.docx"] if kind != "review" else []
    reviews = ["action_items.json","report.md"] if kind != "sales" else []
    expected = sales+reviews+(["manifest.json","overview.md"] if kind=="combined" else [])
    for name in expected:
        path = artifacts/name
        present = path.is_file() and not path.is_symlink() and 0 < path.stat().st_size <= 8*1024**2
        check("file/"+name, present, True)
        if present:
            hashes.append(dict(name=name,sha256=sha(path)))
    def guard(required, fn):
        # Every run on identical inputs has the same denominator, even if parsing fails.
        start = len(checks)
        try:
            fn()
        except Exception:
            pass
        completed = {c["name"] for c in checks[start:]}
        checks.extend(dict(name=n,passed=False) for n in required if n not in completed)
    if sales:
        rows, metrics = sales_truth(inputs)
        def cleaned():
            with (artifacts/"cleaned.csv").open(newline="",encoding="utf-8") as f:
                reader=csv.DictReader(f)
                check("cleaned/header",reader.fieldnames,["order_id","date","region","net_cents"])
                check("cleaned/transactions",list(reader),rows)
        def summary():
            actual = read("summary.json")
            check("summary/schema",sorted(actual),sorted(metrics))
            for key,value in metrics.items():
                check("summary/"+key, actual.get(key),value)
        def report():
            path = artifacts/"report.docx"
            check_archive(path)
            tables = Document(path).tables
            check("report/table_count",len(tables),3)
            for index, keys in enumerate([dict((k,metrics[k]) for k in ("order_count","net_cents","top_region")),
                                        metrics["by_region"],metrics["anomalies"]]):
                pairs = [[c.text for c in row.cells] for row in tables[index].rows]
                check("report/table"+str(index),sorted(pairs),sorted([k,str(v) if v is not None else "N/A"] for k,v in keys.items()))
        guard(["cleaned/header","cleaned/transactions"],cleaned)
        guard(["summary/schema"]+["summary/"+k for k in metrics],summary)
        guard(["report/table_count"]+["report/table"+str(i) for i in range(3)],report)
    if reviews:
        items = review_truth(inputs)
        guard(["items/fields_and_sources"],lambda:check("items/fields_and_sources",read("action_items.json"),items))
        def review_report():
            lines = (artifacts/"report.md").read_text().splitlines()
            entries = [line for line in lines if line.startswith("- ")]
            check("review/item_count",len(entries),len(items))
            for i,item in enumerate(items):
                source = ", ".join(s["file"]+"#"+str(s["position"]) for s in item["sources"])
                fields = [item["task"], ", ".join(item["owners"]) or "待定",
                          ", ".join(item["due_dates"]) or "待定","有冲突" if item["conflict"] else "无冲突",source]
                check("review/item"+str(i),entries[i][2:].split(" ｜ "),fields)
        guard(["review/item_count"]+["review/item"+str(i) for i in range(len(items))],review_report)
    if kind == "combined":
        def combined():
            truth = dict(inputs={p.name:sha(p) for p in inputs.iterdir()},
                         stages={name:sha(artifacts/name) for name in sales+reviews}, orders=len(rows),
                         net_cents=metrics["net_cents"], items=len(items))
            check("manifest/stages_and_counts",read("manifest.json"),truth)
            overview = (artifacts/"overview.md").read_text().splitlines()
            for key in ("orders","net_cents","items"):
                check("overview/"+key, overview.count(f"- {key} = {truth[key]}"),1)
            check("overview/manifest",sha(artifacts/"manifest.json") in "\n".join(overview), True)
        guard(["manifest/stages_and_counts","overview/orders","overview/net_cents","overview/items","overview/manifest"],combined)
    errors = [c["name"] for c in checks if not c["passed"]]
    return dict(passed=not errors, checks=checks, errors=errors, artifactHashes=hashes)


