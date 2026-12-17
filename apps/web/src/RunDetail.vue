<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, computed, nextTick } from 'vue';
import RecoveryTrail from './RecoveryTrail.vue';
import { api, base, format, date, go, terminal } from './api';
const props = defineProps<{ id: string }>(),
  path = '/runs/' + encodeURIComponent(props.id);
const run = ref<any>(null),
  approvals = ref<any[]>([]),
  checkpoints = ref<any[]>([]),
  artifacts = ref<any[]>([]),
  events = ref<any[]>([]);
const connected = ref(false),
  error = ref(''),
  busy = ref(false),
  filter = ref(''),
  cursor = ref(0);
const types = computed(() => [...new Set(events.value.map((e) => e.type))]),
  filtered = computed(() => events.value.filter((e) => !filter.value || e.type === filter.value));
const clock = ref(Date.now()),
  refreshError = ref('');
const labels: Record<string, string> = {
  clean_sales: '清洗销售订单',
  summarize_sales: '汇总销售数据',
  write_sales_report: '生成销售报告',
  merge_items: '合并文档行动项',
  write_review: '生成文档核对报告',
  assemble_manifest: '汇总交付清单',
  write_overview: '撰写交付概览'
};
const pending = computed(() =>
  run.value?.status === 'WAITING_APPROVAL' ? approvals.value.filter((a) => a.state === 'pending') : []
);
async function inspect(seq: number) {
  filter.value = '';
  await nextTick();
  const row = document.getElementById('event-' + seq) as HTMLDetailsElement | null;
  if (row) {
    row.open = true;
    row.querySelector('summary')?.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'center' });
  }
}
let es: EventSource | undefined,
  timer: ReturnType<typeof setInterval> | undefined,
  disposed = false,
  retry: ReturnType<typeof setTimeout> | undefined,
  refreshing = false;
async function refresh() {
  if (refreshing) return;
  refreshing = true;
  try {
    const [r, a, c, f] = await Promise.all([
      api(path),
      api(path + '/approvals'),
      api(path + '/checkpoints'),
      api(path + '/artifacts')
    ]);
    run.value = r;
    approvals.value = a;
    checkpoints.value = c;
    artifacts.value = f;
    refreshError.value = '';
  } catch {
    refreshError.value = '暂时无法同步运行状态，正在重连…';
  } finally {
    refreshing = false;
  }
}
function append(e: any) {
  if (Number.isInteger(e.seq) && e.seq > cursor.value) {
    events.value.push(e);
    cursor.value = e.seq;
  }
}
async function connect() {
  try {
    await refresh();
    for (;;) {
      const batch = await api(path + '/events?afterSeq=' + cursor.value + '&limit=200');
      if (disposed) return;
      for (const e of batch) append(e);
      if (batch.length < 200) break;
    }
    if (disposed) return;
    es = new EventSource(base + path + '/stream?afterSeq=' + cursor.value);
    es.onopen = () => {
      connected.value = true;
    };
    es.onerror = () => {
      connected.value = false;
    };
    es.onmessage = (m) => {
      if (!m.data) return;
      try {
        const ev = JSON.parse(m.data);
        append(ev);
        if (/approval|run\.state|validator|artifact/.test(ev.type)) void refresh();
      } catch {
        error.value = '事件格式无效';
      }
    };
    timer = setInterval(() => {
      clock.value = Date.now();
      void refresh();
    }, 1000);
  } catch {
    refreshError.value = '暂时无法获取事件，正在重连…';
    if (!disposed) retry = setTimeout(connect, 1500);
  }
}
async function action(name: string, url = path + '/' + name, data?: unknown) {
  busy.value = true;
  error.value = '';
  try {
    const r = await api(url, 'POST', data);
    if (name === 'rerun') go('run', r.id);
    else await refresh();
  } catch (e) {
    error.value = String(e);
  } finally {
    busy.value = false;
  }
}
onMounted(connect);
onBeforeUnmount(() => {
  disposed = true;
  clearTimeout(retry);
  es?.close();
  clearInterval(timer);
});
</script>
<template>
  <p v-if="error || refreshError" class="alert">{{ error || refreshError }}</p>
  <p v-if="!run && !error">正在读取运行…</p>
  <template v-if="run">
    <section class="panel">
      <div class="heading">
        <div>
          <h2>
            {{ run.config?.caseId || '自定义任务' }} ·
            {{ run.config?.provider === 'offline' ? '离线演练' : run.config?.model }}
          </h2>
          <p style="overflow-wrap: anywhere">{{ run.config?.goal }}</p>
          <small
            >{{ date(run.createdAt) }} · <code>{{ id }}</code></small
          >
        </div>
        <span class="tag">{{ run.status }}</span>
      </div>
      <p v-if="run.errorCode" class="alert">{{ run.errorCode }}</p>
      <div class="actions">
        <button v-if="!terminal.includes(run.status)" :disabled="busy" @click="action('cancel')">取消运行</button
        ><button v-if="run.status === 'INTERRUPTED'" :disabled="busy" @click="action('resume')">恢复</button
        ><button :disabled="busy" @click="action('rerun')">从头重跑</button
        ><a :href="base + path + '/export'" download>导出 Trace</a>
      </div>
      <details>
        <summary>配置快照、预算与用量</summary>
        <pre>{{ format({ profileId: run.profileId, usage: run.usage, config: run.config }) }}</pre>
      </details>
    </section>
    <section v-for="a in pending" :key="a.id" class="panel approval">
      <div class="heading">
        <h2>待审批操作 · {{ labels[a.action] || '未知操作' }}</h2>
        <span class="tag">{{
          clock >= a.expiresAt ? '已到期' : '剩余 ' + Math.ceil((a.expiresAt - clock) / 1000) + ' 秒'
        }}</span>
      </div>
      <div v-if="a.target">
        将在本次运行的产物目录写入 <strong>{{ a.target }}</strong
        >，同名文件将被覆盖。
      </div>
      <p v-else class="alert">无法识别目标文件，已停用批准操作。</p>
      <p>仅对本次调用有效 · {{ date(new Date(a.expiresAt).toISOString()) }} 到期</p>
      <div class="actions">
        <button
          v-for="d in ['approve', 'deny']"
          :key="d"
          :class="{ primary: d === 'approve' }"
          :disabled="busy || !!refreshError || clock >= a.expiresAt || (d === 'approve' && !a.target)"
          @click="action('decision', '/approvals/' + a.id + '/decision', { decision: d, argsHash: a.argsHash })"
        >
          {{ d === 'approve' ? '批准' : '拒绝' }}
        </button>
      </div>
      <details>
        <summary>操作参数与审批凭据</summary>
        <pre>{{ format(a) }}</pre>
      </details>
    </section>
    <RecoveryTrail :events="events" @inspect="inspect" />
    <div class="cols">
      <section class="panel">
        <div class="heading">
          <h2>事件时间线</h2>
          <small>{{ connected ? '实时连接' : '连接恢复中' }}</small>
        </div>
        <select aria-label="事件类型" v-model="filter">
          <option value="">全部事件</option>
          <option v-for="t in types">{{ t }}</option>
        </select>
        <p v-if="!filtered.length" class="empty">暂无事件</p>
        <details v-for="e in filtered" :key="e.seq" :id="'event-' + e.seq" class="event">
          <summary>
            <code>#{{ e.seq }}</code> {{ e.type }} <small>{{ date(e.timestamp) }}</small>
          </summary>
          <pre>{{ format(e.payload) }}</pre>
        </details>
      </section>
      <div>
        <section class="panel">
          <h2>验证与产物</h2>
          <p>{{ run.validation ? (run.validation.passed ? '验证通过' : '验证失败') : '等待验证' }}</p>
          <details v-if="run.validation">
            <summary>逐项检查</summary>
            <pre>{{ format(run.validation) }}</pre>
          </details>
          <a v-for="f in artifacts" class="row" :href="base + '/artifacts/' + f.id + '/download'" download
            >{{ f.name }} <small>{{ f.size }} B</small></a
          >
          <p v-if="!artifacts.length" class="empty">尚无已注册产物</p>
        </section>
        <section class="panel">
          <h2>检查点</h2>
          <p v-if="!checkpoints.length" class="empty">尚无安全检查点</p>
          <details v-for="c in checkpoints">
            <summary>#{{ c.seq }} · {{ c.kind }}</summary>
            <pre>{{ format(c) }}</pre>
          </details>
        </section>
      </div>
    </div></template
  >
</template>
