---
name: sales-analysis
description: Inspect monthly sales tables, reconcile exceptional order rows, and produce auditable sales summaries and reports.
metadata:
  version: "1"
---
列出当前输入并检查各源表的列、样例、来源月份及异常。先核对数据字典，再选择登记的清洗动作。同一订单的重复行、负数退款、取消订单与缺字段应分别处理。不要从预览样例推算总量。

先完成清洗并保留异常分类，然后根据清洗产物计算总额、订单数和分组值。生成 DOCX 后核对实际产物清单。数据契约见 references/ledger.md。若表头或文件格式不符，报告失败来源；勿猜测缺失金额。

交付 cleaned.csv、summary.json 和 report.docx。报告表格应与汇总文件的单位、舍入规则一致。