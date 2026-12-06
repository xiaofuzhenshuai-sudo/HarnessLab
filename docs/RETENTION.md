# 本地运行保留期

从仓库根目录运行。服务没有周期删除任务。维护工具默认列出结束超过 30 天、可安全独立清理的终态 run；单次最多选取最早的 100 个。可在本地 .env 设置 RETENTION_DAYS，或用 --days 传入 1 至 36500 的整数日数。

```powershell
npx tsx scripts/retention.ts --mode list --days 90
npx tsx scripts/retention.ts --mode export --days 90
npx tsx scripts/retention.ts --mode purge --days 90
```

--data 可指定另一个已初始化的 HarnessLab 数据根目录，默认读取 DATA_DIR。推荐在本机服务停止后执行显式 purge。list 及 export 以只读方式打开数据库。export 在 data/retention-exports 生成仅含摘要与脱敏有序事件的 JSONL，临时文件写完后原子改名。它用于保留观测记录。若需要恢复全部输入和产物，应当先在服务关闭后备份整个 DATA_DIR，含 SQLite、WAL 和恢复密钥。

purge 适用于 SUCCEEDED、FAILED、CANCELLED、BUDGET_EXCEEDED。条件包括结束时间早于截止日、已释放 lease/owner、没有 experiment_runs 引用、没有子 run 引用。中断和待核对的任务保留。任务定义、配置、实验、其他运行、导出目录都保留。

每项清理都在 SQLite 写事务中重新检查引用与状态，记录待清理目录的设备与 inode，然后删除该 run 的附属行。只有已提交的待清理记录才会触发文件删除；目标固定为 runs 下一个 UUID 子目录。工具检查路径真实归属、顶级布局、设备、链接、硬链接、层数与条目上限，并逐个删除清单条目。发生进程终止或文件占用时，下一次显式 purge 会优先排空遗留记录。若原目录已经消失可结束；若目录被替换或出现异常布局则停止并保留待处理记录。

该流程假设本机其他受信进程不会同时改动历史工作区，维护中不要手工迁移文件。测试使用临时目录，可运行 `npx vitest run tests/integration/retention.test.ts`。