<script setup lang="ts">
import {ref,computed,watch} from 'vue'
import {api,useLoad,go} from './api'
const cases=ref<any[]>([]),profiles=ref<any[]>([]),recent=ref<any[]>([]),health=ref<any>({})
const selected=ref(''),profile=ref(''),goal=ref(''),files=ref<File[]>([]),busy=ref(false),fault=ref('')
const sample=computed(()=>cases.value.find(x=>x.id===selected.value))
const conf=computed(()=>profiles.value.find(x=>x.id===profile.value)?.config)
watch(sample,v=>{goal.value=v?.goal??''})
const {loading,error,refresh}=useLoad(async()=>{
 const [c,p,h,r]=await Promise.all([api('/eval/cases'),api('/profiles'),api('/health'),api('/runs?limit=4')])
 cases.value=c;profiles.value=p;health.value=h;recent.value=r
 selected.value=c.find((x:any)=>x.id==='sales-basic')?.id??c[0]?.id;profile.value=p.find((x:any)=>x.id==='offline')?.id??p[0]?.id
})
async function start(){
 if(busy.value)return;busy.value=true;fault.value=''
 try{const t=await api('/tasks','POST',{caseId:selected.value,goal:goal.value})
 for(const file of files.value){const f=new FormData();f.append('file',file);await api('/tasks/'+t.id+'/inputs','POST',f)}
 const r=await api('/tasks/'+t.id+'/runs','POST',{profileId:profile.value});go('run',r.id)
 }catch(e){fault.value=String(e)}finally{busy.value=false}
}
</script>
<template><p v-if="loading">正在读取工作区…</p><p v-else-if="error" class="alert">{{error}} <button @click="refresh">重试</button></p>
<div v-else class="cols"><form class="panel" @submit.prevent="start"><h2>新建运行</h2>
<label>任务模板<select v-model="selected" required><option v-for="c in cases" :value="c.id">{{c.id}} · 场景 {{c.scenario}}</option></select></label>
<label>任务目标<textarea v-model="goal" rows="5" required maxlength="8000"/></label>
<label>运行配置<select v-model="profile" required><option v-for="p in profiles" :value="p.id">{{p.name}} · {{p.config.provider==='offline'?'Offline':p.config.model}}</option></select></label>
<details><summary>输入文件（{{sample?.inputs.length??0}}）</summary><ul><li v-for="f in sample?.inputs">{{f.name}}</li></ul><label>追加输入<input type="file" multiple accept=".csv,.xlsx,.txt,.md,.docx" @change="files=Array.from(($event.target as HTMLInputElement).files||[])"/></label></details>
<p v-if="fault" class="alert">{{fault}}</p><div class="actions"><button class="primary" :disabled="busy||!sample||!conf">{{busy?'正在提交…':'启动运行 →'}}</button></div></form>
<div><section class="panel"><h2>运行环境</h2><dl><dt>Provider</dt><dd>{{conf?.provider==='offline'?'Offline · 确定性脚本':conf?.model}}</dd><dt>DeepSeek 密钥</dt><dd>{{health.providerConfigured?'已配置':'未配置'}}</dd><dt>运行时</dt><dd>{{conf?.adapter}}</dd><dt>Skill 策略</dt><dd>{{conf?.skillStrategy}}</dd><dt>最大轮数</dt><dd>{{conf?.limits?.maxTurns}}</dd></dl></section>
<section class="panel"><div class="heading"><h2>最近运行</h2><a href="#/runs">查看全部</a></div><p v-if="!recent.length" class="empty">尚无运行记录</p><a class="row" v-for="r in recent.slice(0,4)" :href="'#/run/'+r.id"><code>{{r.id.slice(0,8)}}</code><span class="tag">{{r.status}}</span></a></section></div></div></template>
