<script setup lang="ts">
import {ref,onMounted,onBeforeUnmount,computed} from 'vue'
import {api,base,format,date,go,terminal} from './api'
const props=defineProps<{id:string}>(),path='/runs/'+encodeURIComponent(props.id)
const run=ref<any>(null),approvals=ref<any[]>([]),checkpoints=ref<any[]>([]),artifacts=ref<any[]>([]),events=ref<any[]>([])
const connected=ref(false),error=ref(''),busy=ref(false),filter=ref(''),cursor=ref(0)
const types=computed(()=>[...new Set(events.value.map(e=>e.type))]),filtered=computed(()=>events.value.filter(e=>!filter.value||e.type===filter.value))
let es:EventSource|undefined,timer:ReturnType<typeof setInterval>|undefined,disposed=false,refreshing=false
async function refresh(){if(refreshing)return;refreshing=true
 try{const [r,a,c,f]=await Promise.all([api(path),api(path+'/approvals'),api(path+'/checkpoints'),api(path+'/artifacts')])
 run.value=r;approvals.value=a;checkpoints.value=c;artifacts.value=f
 }catch(e){error.value=String(e)}finally{refreshing=false}
}
function append(e:any){if(Number.isInteger(e.seq)&&e.seq>cursor.value){events.value.push(e);cursor.value=e.seq}}
async function connect(){
 try{await refresh()
   for(;;){const batch=await api(path+'/events?afterSeq='+cursor.value+'&limit=200')
     if(disposed)return
     for(const e of batch)append(e)
     if(batch.length<200)break
   }
   if(disposed)return
   es=new EventSource(base+path+'/stream?afterSeq='+cursor.value)
   es.onopen=()=>{connected.value=true}
   es.onerror=()=>{connected.value=false}
   es.onmessage=m=>{if(!m.data)return;try{const ev=JSON.parse(m.data);append(ev);if(/approval|status|validator|artifact/.test(ev.type))void refresh()}catch{error.value='事件格式无效'}}
   timer=setInterval(refresh,1200)
 }catch(e){error.value=String(e)}
}
async function action(name:string,url=path+'/'+name,data?:unknown){
 busy.value=true;error.value=''
 try{const r=await api(url,'POST',data);if(name==='rerun')go('run',r.id);else await refresh()}
 catch(e){error.value=String(e)}finally{busy.value=false}
}
onMounted(connect);onBeforeUnmount(()=>{disposed=true;es?.close();clearInterval(timer)})
</script><template><p v-if="error" class="alert">{{error}}</p><p v-if="!run&&!error">正在读取运行…</p><template v-if="run">
<section class="panel"><div class="heading"><div><code>{{id}}</code><p>{{date(run.createdAt)}} · {{run.profileId}} · {{run.config?.provider==='offline'?'Offline':run.config?.model}}</p></div><span class="tag">{{run.status}}</span></div><p v-if="run.errorCode" class="alert">{{run.errorCode}}</p>
<div class="actions"><button v-if="!terminal.includes(run.status)" :disabled="busy" @click="action('cancel')">取消运行</button><button v-if="run.status==='INTERRUPTED'" :disabled="busy" @click="action('resume')">恢复</button><button :disabled="busy" @click="action('rerun')">从头重跑</button><a :href="base+path+'/export'" download>导出 Trace</a></div>
<details><summary>配置快照与预算</summary><pre>{{format(run.config)}}</pre></details><details><summary>用量</summary><pre>{{format(run.usage)}}</pre></details>
</section><section v-for="a in approvals.filter(x=>String(x.state).toUpperCase()==='PENDING')" class="panel approval"><h2>待审批操作</h2><pre>{{format(a)}}</pre><div class="actions"><button v-for="d in ['approve','deny']" :disabled="busy" @click="action('decision','/approvals/'+a.id+'/decision',{decision:d,argsHash:a.argsHash})">{{d==='approve'?'批准':'拒绝'}}</button></div></section>
<div class="cols"><section class="panel"><div class="heading"><h2>事件时间线</h2><small>{{connected?'实时连接':'连接恢复中'}}</small></div><select aria-label="事件类型" v-model="filter"><option value="">全部事件</option><option v-for="t in types">{{t}}</option></select><p v-if="!filtered.length" class="empty">暂无事件</p><details v-for="e in filtered" :key="e.seq" class="event"><summary><code>#{{e.seq}}</code> {{e.type}} <small>{{date(e.timestamp)}}</small></summary><pre>{{format(e.payload)}}</pre></details></section>
<div><section class="panel"><h2>验证与产物</h2><p>{{run.validation?(run.validation.passed?'验证通过':'验证失败'):'等待验证'}}</p><details v-if="run.validation"><summary>逐项检查</summary><pre>{{format(run.validation)}}</pre></details><a v-for="f in artifacts" class="row" :href="base+'/artifacts/'+f.id+'/download'" download>{{f.name}} <small>{{f.size}} B</small></a><p v-if="!artifacts.length" class="empty">尚无已注册产物</p></section><section class="panel"><h2>检查点</h2><p v-if="!checkpoints.length" class="empty">尚无安全检查点</p><details v-for="c in checkpoints"><summary>#{{c.seq}} · {{c.kind}}</summary><pre>{{format(c)}}</pre></details></section></div></div></template></template>
