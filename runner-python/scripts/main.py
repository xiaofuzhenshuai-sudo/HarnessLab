"""Only fixed entry points are exposed by the MCP server."""
from pathlib import Path
import json, signal, sys
from formats import file_id, paragraphs, table_rows
from sales import clean_sales, summarize_sales, write_sales_report
from review import merge_items, write_review, assemble_manifest
from validators.oracle import validate

def dispatch(action, argument=None, inputs=Path("/inputs"), artifacts=Path("/artifacts"), output=Path("/output")):
    if action == "inspect_table":
        columns, rows = table_rows(file_id(inputs, argument))
        return dict(columns=columns[:32], row_count=len(rows),
                    sample=[{k:v[:256] for k,v in list(row.items())[:32]} for row in rows[:3]],
                    incomplete_rows=sum(len(row)<len(columns) or any(not c for c in row.values()) for row in rows))
    if action == "inspect_document":
        parts = paragraphs(file_id(inputs, argument))
        return dict(file=argument, count=len(parts), paragraphs=[dict(position=n,text=t[:600]) for n,t in parts[:24]])
    if action == "validate":
        return validate(argument, inputs, artifacts)
    if action == "clean_sales":
        clean_sales(inputs, output)
    elif action == "summarize_sales":
        summarize_sales(inputs, artifacts, output)
    elif action == "write_sales_report":
        write_sales_report(artifacts, output)
    elif action == "merge_items":
        merge_items(inputs, output)
    elif action == "write_review":
        write_review(artifacts, output)
    elif action == "write_overview":
        import hashlib
        manifest = artifacts/"manifest.json"
        facts = json.loads(manifest.read_text())
        lines = ["# 批次汇总", "", "清单 SHA-256 "+hashlib.sha256(manifest.read_bytes()).hexdigest(), ""]
        lines += [f"- {key} = {facts[key]}" for key in ("orders", "net_cents", "items")]
        (output/"overview.md").write_text("\n".join(lines)+"\n")
    elif action == "assemble_manifest":
        assemble_manifest(inputs, artifacts, output)
    else:
        raise ValueError("UNKNOWN_ACTION")
    return dict(action=action)

if __name__ == "__main__":
    signal.alarm(25)
    try:
        result = dispatch(*sys.argv[1:])
        print(json.dumps(result, ensure_ascii=False))
    except Exception as exc:
        # Untrusted spreadsheet cells and filenames may be present in exception messages.
        print(json.dumps({"error": type(exc).__name__}))
        sys.exit(1)


