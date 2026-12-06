<script setup lang="ts">
import {ref,onMounted,onBeforeUnmount,computed} from 'vue'
import Workbench from './Workbench.vue'
import Runs from './Runs.vue'
import RunDetail from './RunDetail.vue'
import Registry from './Registry.vue'
import Eval from './Eval.vue'
import {api} from './api'
const items=[['home','工作台','⌘'],['runs','任务运行','≡'],['skills','Skills','◇'],['mcp','MCP 服务','⇄'],['eval','评测中心','▤'],['settings','设置 / 关于','⚙']]
const path=ref(location.hash),online=ref<boolean|null>(null)
function nav(){path.value=location.hash}
onMounted(async()=>{window.addEventListener('hashchange',nav);try{await api('/health');online.value=true}catch{online.value=false}})
onBeforeUnmount(()=>window.removeEventListener('hashchange',nav))
const parts=computed(()=>path.value.replace(/^#\/?/,'').split('/'))
const view=computed(()=>parts.value[0]||'home')
const title=computed(()=>view.value==='run'?'运行详情':items.find(r=>r[0]===view.value)?.[1]||'工作台')
</script>
<template><div class="shell"><aside><a href="#/home" class="brand"><b>H</b>HarnessLab</a><nav><a v-for="[id,label,icon] in items" :href="'#/'+id" :class="{active:view===id||(view==='run'&&id==='runs')}"><i>{{icon}}</i>{{label}}</a></nav><div class="sidefoot"><span class="dot" :class="{on:online}"></span>{{online===null?'连接中':online?'本地服务已连接':'服务离线'}}</div></aside>
<main><div class="crumb">HarnessLab <span>/</span> {{title}}</div><header><h1>{{title}}</h1></header>
<Workbench v-if="view==='home'"/><Runs v-else-if="view==='runs'"/><RunDetail v-else-if="view==='run'" :key="parts[1]" :id="parts[1]"/><Eval v-else-if="view==='eval'"/><Registry v-else-if="['skills','settings','mcp'].includes(view)" :mode="view" :key="view"/><p v-else>页面不存在</p></main></div></template>
