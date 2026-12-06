<script setup lang="ts">
import {ref} from 'vue'
import ProfileEditor from './ProfileEditor.vue'
import {api,useLoad,format} from './api'
const props=defineProps<{mode:string}>(),rows=ref<any[]>([]),health=ref({}),selected=ref(''),info=ref<any>(null),fault=ref(''),busy=ref(false)
const {loading,error,refresh}=useLoad(async()=>{
 if(props.mode==='settings'){[health.value,rows.value]=await Promise.all([api('/health'),api('/profiles')]);return}
 rows.value=await api(props.mode==='skills'?'/skills':'/mcp/servers')
})
async function act(fn:()=>Promise<void>){busy.value=true;fault.value='';try{await fn()}catch(e){fault.value=String(e)}finally{busy.value=false}}
async function preview(id:string){await act(async()=>{selected.value=id;info.value=await api(props.mode==='skills'?'/skills/'+encodeURIComponent(id):'/mcp/servers/'+encodeURIComponent(id)+'/tools')})}
async function change(row:any){await act(async()=>{
 if(props.mode==='skills')await api('/skills/'+row.name,'PATCH',{enabled:!row.enabled})
 else await api('/mcp/servers/'+row.id+'/connect','POST')
 await refresh();selected.value='';info.value=null
})}
</script><template><p v-if="error||fault" class="alert">{{error||fault}}</p><div class="bar"><button @click="refresh" :disabled="busy">刷新</button><button v-if="mode==='skills'" :disabled="busy" @click="act(async()=>{await api('/skills/rescan','POST');await refresh()})">重新扫描</button></div><p v-if="loading">正在载入…</p>
<template v-else-if="mode==='settings'"><section class="panel"><h2>服务状态</h2><pre>{{format(health)}}</pre></section><section class="panel"><h2>模型与预算配置</h2><details v-for="p in rows"><summary>{{p.name}} · {{p.config.provider}}</summary><pre>{{format(p.config)}}</pre></details></section><ProfileEditor :profiles="rows" @saved="refresh"/></template>
<template v-else><p v-if="!rows.length&&!loading" class="empty">暂无登记记录</p><section class="panel" v-for="r in rows"><div class="heading"><h2>{{r.name||r.id}}</h2><span class="tag">{{mode==='skills'?(r.enabled?'已启用':'已停用'):r.status}}</span></div><p>{{r.description||r.lastError}}</p><code>{{r.hash||r.versionHash}}</code><div class="actions"><button :disabled="busy" @click="preview(r.name||r.id)">{{mode==='skills'?'预览正文':'发现工具'}}</button><button :disabled="busy" @click="change(r)">{{mode==='skills'?(r.enabled?'停用':'启用'):'连接服务'}}</button></div><pre v-if="selected===(r.name||r.id)">{{mode==='skills'?(info?.body||info?.content||format(info)):format(info)}}</pre></section></template></template>
