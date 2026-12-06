"""Generate synthetic, reproducible fixtures. Run in the runner image with benchmarks mounted."""
import csv, hashlib, json, re, tempfile
from datetime import datetime
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
from docx import Document
from openpyxl import Workbook

ROOT = Path(__file__).resolve().parent
KIND = {"A":"sales", "B":"review","C":"combined"}
GOAL = {"A":"按数据字典清洗月度订单，核对各地区净销售额与退款，生成清洗明细、结构化统计及销售报告。",
        "B":"整理会议纪要中的行动事项，逐条关联来源，保留分歧及待定信息，生成结构化清单与报告。",
        "C":"交付批次汇总，核对销售净额、文档事项和各阶段的校验值，生成汇总清单与报告。"}
SALES = ["cleaned.csv","summary.json","report.docx"]
DOCS = ["action_items.json","report.md"]

def deterministic_zip(path):
    original = path.read_bytes()
    import io
    with ZipFile(io.BytesIO(original)) as source, ZipFile(path,"w") as target:
        for name in sorted(source.namelist()):
            data = source.read(name)
            if name == "docProps/core.xml":
                data = re.sub(rb"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ",b"2025-01-01T00:00:00Z",data)
            target.writestr(ZipInfo(name,(2025,1,1,0,0,0)),data,compress_type=ZIP_DEFLATED)

def sales(folder, variant):
    head = ["order_id","date","region","amount","status"]
    january = [["ORD-101","2025-01-08","华东","100.00","paid"],
               ["ORD-102","2025/01/16","华北","49.995","paid"],
               ["ORD-103","2025-01-25","华南","20.00","cancelled"]]
    february = [["ORD-101","2025-02-01","华东","100","paid"],
                ["ORD-104","2025-02-05","华东","3.15","refunded"],
                ["","2025-02-06","华北","15","paid"]]
    if variant == 1:
        february.extend([["ORD-105","2025-02-07","华北","500.50","refunded"],["ORD-106","2025-02-08","华南","0","paid"]])
    elif variant == 2:
        january[0][2]=""
        february.extend([["ORD-105","2025-02-31","华北","33","paid"],["ORD-106","2025-02-08","华南","NaN","paid"]])
    elif variant == 3:
        january = [["ORD-107","2025-01-12","华东","120","paid"]]
        february = [["ORD-108","2025-02-28","华北","120","paid"]]
    with (folder/"01-orders.csv").open("w",encoding="utf-8",newline="") as out:
        csv.writer(out).writerows([head]+january)
    book = Workbook()
    for row in [head]+february:
        book.active.append(row)
    dest = folder/"02-orders.xlsx"
    book.save(dest)
    deterministic_zip(dest)
    (folder/"data-dictionary.md").write_text("# 订单字典\n按文件名字典序及行号读取。cancelled 先排除，必填、日期、状态和非负金额校验后按 order_id 首条去重。paid 为正，refunded 为负，逐条四舍五入到分。日期接受 YYYY-MM-DD 和 YYYY/MM/DD。并列首位按地区名排序。\n",encoding="utf-8")

def docs(folder, variant):
    rows = ["季度会议摘录", "事项：交付盘点 | 林甲 | 2025-03-07", "事项：抽样复查 | 待定 | 待定"]
    extra = ["验收周会补记", "事项：交付盘点 | 林甲 | 2025-03-07", "事项：样品交接 | 梁乙 | 2025-03-15"]
    if variant == 1:
        extra.append("事项：交付盘点 | 王丙 | 2025-03-09")
    elif variant == 2:
        extra.extend(["事项：抽样复查 | 杨丁 | 待定","事项：延期说明 | ? | ?"])
    elif variant == 3:
        extra = ["复查暂缓，等待新的业务决议。"]
    (folder/"minutes-first.txt").write_text("\n".join(rows)+"\n",encoding="utf-8")
    (folder/"minutes-notes.md").write_text("# 补充\n事项：编目 | 梁乙 | 2025-03-08\n",encoding="utf-8")
    report = Document()
    for line in extra: report.add_paragraph(line)
    dest = folder/"minutes-final.docx"
    report.save(dest)
    deterministic_zip(dest)

def main():
    manifests = []
    for scenario, kind in KIND.items():
        variants = {"A":["basic","refund","missing","tie"],"B":["basic","conflict","missing","sparse"],
                    "C":["basic","refund-conflict","missing","tie-sparse"]}[scenario]
        for i,suffix in enumerate(variants):
            cid = kind+"-"+suffix
            folder = ROOT/"fixtures"/cid
            folder.mkdir(exist_ok=True,parents=True)
            if scenario in ("A","C"): sales(folder,i)
            if scenario in ("B","C"): docs(folder,i)
            expected = SALES if scenario=="A" else DOCS if scenario=="B" else SALES+DOCS+["manifest.json","overview.md"]
            inputs = [dict(name=p.name,sha256=hashlib.sha256(p.read_bytes()).hexdigest()) for p in sorted(folder.iterdir())]
            manifests.append(dict(id=cid,scenario=scenario,goal=GOAL[scenario],inputs=inputs,expectedArtifacts=expected,
                                  validator=kind,timeoutSeconds=180,maxTurns=24,
                                  faultProfiles=["model_timeout","mcp_disconnect","after_commit"] if scenario=="C" else []))
    (ROOT/"cases").mkdir(exist_ok=True)
    (ROOT/"cases"/"index.json").write_text(json.dumps(manifests,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")

if __name__=="__main__": main()

