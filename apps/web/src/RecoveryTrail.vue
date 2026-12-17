<script setup lang="ts">
import { computed } from 'vue';

type TraceEvent = { seq: number; timestamp: string; type: string; payload: Record<string, any> };
const props = defineProps<{ events: TraceEvent[] }>();
defineEmits<{ inspect: [seq: number] }>();

const trail = computed(() => {
  const rows: { seq: number; time: string; title: string; detail: string; warning: boolean }[] = [];
  const starts = new Map<string, number>();
  for (const { type, payload: p, timestamp, seq } of props.events) {
    const add = (title: string, detail: string, warning = false) =>
      rows.push({
        seq,
        time: new Date(timestamp).toLocaleTimeString('zh-CN', { hour12: false }),
        title,
        detail,
        warning
      });
    if (type === 'tool.start') starts.set(p.callId, (starts.get(p.callId) ?? 0) + 1);
    if (type === 'run.state' && p.status === 'INTERRUPTED') {
      add('运行中断', p.errorCode === 'LEASE_EXPIRED' ? '执行进程的租约已过期' : p.errorCode || '等待恢复', true);
    }
    if (type === 'run.state' && p.status === 'NEEDS_RECONCILIATION') {
      add('暂停写入', '无法确认上次写入的结果，请人工核对产物和回执', true);
    }
    if (type === 'approval.restored') add('恢复原审批', p.target + ' · 到期时间不变');
    if (type === 'tool.end' && p.name === 'mcp__workspace__run_report_action' && p.result?.reconciled === true) {
      const name = p.result.artifacts?.[0]?.name ?? p.callId;
      const count = starts.get(p.callId);
      add('写入已核对', name + ' · SHA-256 一致' + (count ? ' · 共派发 ' + count + ' 次' : ''));
    }
    if (rows.length && type === 'run.state' && p.status === 'SUCCEEDED')
      add('运行完成', '独立验证通过，产物已登记');
  }
  return rows;
});
</script>

<template>
  <section v-if="trail.length" class="panel" aria-label="故障恢复记录">
    <div class="heading">
      <h2>故障恢复记录</h2>
      <small>点击查看原始事件</small>
    </div>
    <ol>
      <li v-for="row in trail" :key="row.seq">
        <button @click="$emit('inspect', row.seq)" :class="{ warning: row.warning }">
          <time>{{ row.time }}</time>
          <strong>{{ row.title }}</strong>
          <span>{{ row.detail }}</span>
          <code>#{{ row.seq }} ↘</code>
        </button>
      </li>
    </ol>
  </section>
</template>

<style scoped>
ol {
  list-style: none;
  padding: 0;
  margin: 0;
}
li + li {
  border-top: 1px solid #e8eee8;
}
button {
  width: 100%;
  display: grid;
  text-align: left;
  align-items: center;
  border: 0;
  grid-template-columns: 80px 118px 1fr auto;
  gap: 12px;
  padding: 10px 6px;
  font-size: 14px;
}
strong {
  display: flex;
  align-items: center;
  gap: 10px;
}
strong::before {
  content: '';
  width: 8px;
  height: 8px;
  background: #287250;
  border-radius: 50%;
}
.warning strong::before {
  background: #bd7824;
}
time,
code {
  color: #53685d;
  font-variant-numeric: tabular-nums;
  font-size: 13px;
}
span {
  overflow-wrap: anywhere;
}
@media (max-width: 780px) {
  button {
    grid-template-columns: auto 1fr auto;
    gap: 6px 12px;
  }
  span {
    grid-row: 2;
    grid-column: 1/-1;
    color: #53685d;
  }
}
</style>
