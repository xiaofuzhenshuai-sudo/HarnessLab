# 订单字典
按文件名字典序及行号读取。cancelled 先排除，必填、日期、状态和非负金额校验后按 order_id 首条去重。paid 为正，refunded 为负，逐条四舍五入到分。日期接受 YYYY-MM-DD 和 YYYY/MM/DD。并列首位按地区名排序。
