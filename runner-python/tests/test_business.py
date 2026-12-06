import csv, json
from pathlib import Path
import pytest
from docx import Document
from zipfile import ZipFile
from main import dispatch
from formats import check_archive, file_id
from validators.oracle import validate

@pytest.fixture
def workspace(tmp_path):
    inputs = tmp_path/"inputs"
    out = tmp_path/"artifacts"
    inputs.mkdir()
    out.mkdir()
    with (inputs/"orders.csv").open("w",newline="") as f:
        csv.writer(f).writerows([
            ["order_id","date","region","amount","status"],
            ["a","2025/01/02","North","20.005","paid"],["a","2025-02-01","North","10","paid"],
            ["b","2025-02-01","North","10","refunded"],["c","","","bogus","cancelled"],
            ["d","2025-02-31","South","10","paid"],["e","2025-01-10","","5","paid"]])
    (inputs/"one.txt").write_text("Meeting\n事项：补货 | 李甲 | 2025-02-18\n事项：复核 | 待定 | ?\n")
    (inputs/"two.md").write_text("事项：补货 | 陈乙 | 2025-02-19\n")
    actions=["clean_sales","summarize_sales","write_sales_report","merge_items","write_review","assemble_manifest","write_overview"]
    for a in actions:
        dispatch(a,None,inputs,out,out)
    return inputs, out

def test_independent_oracle_agrees(workspace):
    inputs, out = workspace
    result=validate("combined",inputs,out)
    assert result["passed"],result
    metrics=json.loads((out/"summary.json").read_text())
    assert metrics==dict(net_cents=1001,order_count=2,top_region="North",by_region={"North":1001},
                         anomalies=dict(refunded=1,duplicate=1,invalid=2,cancelled=1))
    tasks=json.loads((out/"action_items.json").read_text())
    assert tasks[0]["conflict"] and tasks[0]["sources"]==[{"file":"one.txt","position":2},{"file":"two.md","position":1}]
    assert tasks[1]["missing"]==["owners","due_dates"]

@pytest.mark.parametrize("artifact",["summary.json","action_items.json","cleaned.csv","report.docx","report.md","manifest.json","overview.md"])
def test_missing_delivery(workspace,artifact):
    inputs,out=workspace
    required = {c["name"] for c in validate("combined",inputs,out)["checks"]}
    (out/artifact).unlink()
    result = validate("combined",inputs,out)
    assert not result["passed"]
    assert {c["name"] for c in result["checks"]} == required

@pytest.mark.parametrize("artifact",["summary.json","action_items.json","report.docx","manifest.json","overview.md"])
def test_corrupt_delivery(workspace,artifact):
    inputs,out=workspace
    (out/artifact).write_bytes(b"bad")
    assert not validate("combined",inputs,out)["passed"]

def test_numeric_tamper(workspace):
    inputs,out=workspace
    p=out/"summary.json"
    m=json.loads(p.read_text())
    m["net_cents"]=m["net_cents"]+1
    p.write_text(json.dumps(m))
    assert "summary/net_cents" in validate("sales",inputs,out)["errors"]

def test_conflicting_document_metric(workspace):
    inputs,out=workspace
    dest=out/"report.docx"
    doc=Document(dest)
    doc.tables[0].rows[0].cells[1].text="999"
    doc.save(dest)
    assert "report/table0" in validate("sales",inputs,out)["errors"]

def test_fabricated_source(workspace):
    inputs,out=workspace
    p=out/"action_items.json"
    items=json.loads(p.read_text())
    items[0]["sources"][0]["position"]=500
    p.write_text(json.dumps(items))
    assert "items/fields_and_sources" in validate("review",inputs,out)["errors"]

def test_extra_json_fields(workspace):
    inputs,out=workspace
    p=out/"summary.json"
    p.write_text(json.dumps({**json.loads(p.read_text()), "invented":True}))
    assert "summary/schema" in validate("sales",inputs,out)["errors"]

def test_bad_action(workspace):
    inputs,out=workspace
    with pytest.raises(ValueError):dispatch("not-an-action",None,inputs,out,out)

@pytest.mark.parametrize("name",["../file","/home/some.txt","..\\file","c:relative",".secret"])
def test_input_scope(workspace,name):
    with pytest.raises(ValueError):file_id(workspace[0],name)

def test_reject_excess_zip_entries(tmp_path):
    path=tmp_path/"test.docx"
    with ZipFile(path,"w") as z:
        for n in range(513):z.writestr(str(n),"")
    with pytest.raises(ValueError, match="OFFICE_SIZE_LIMIT"):check_archive(path)

def test_unknown_validator(workspace):
    with pytest.raises(ValueError):validate("other",*workspace)


