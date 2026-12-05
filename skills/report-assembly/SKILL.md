---
name: report-assembly
description: Assemble validated table and document outputs into a delivery manifest and overview, with provenance checks after interruption.
metadata:
  version: "1"
---
先核对验收要求和真实产物清单。依赖的销量统计及会议事项未生成时，先完成对应分析；不要为缺失文件预填名称或散列。只在各源报告完成后整理 overview.md 和最终 manifest.json，以防摘要引用过期内容。

恢复运行时先查看已有产物和最近工具结果。涉及覆盖的操作必须交给平台审批。哈希或来源不一致时说明原因并停止重复写入，参考 references/delivery.md。