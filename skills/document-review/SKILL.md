---
name: document-review
description: Merge action items in meeting minutes with source locators and preserve disagreements across document revisions.
metadata:
  version: "1"
---
列出本次输入并抽取会议记录。保留原始文件标识及段落位置，区分已明确的负责人、待定事项和相互矛盾的截止日期。遇到冲突时保留双方来源，按数据字典的版本规则选取最终值；缺少依据时标记待确认。

通过独立的合并和报告动作交付 action_items.json 及 report.md。两份文件中的事项标识、负责人、日期和来源应一致。逐项核对，不得把与会人员名单误作负责人。参考 references/sources.md。