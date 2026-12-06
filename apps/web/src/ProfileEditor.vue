<script setup lang="ts">
import {ref} from 'vue'
import {api} from './api'
const emit=defineEmits<{saved:[]}>()
const props=defineProps<{profiles:any[]}>()
const editing=ref(''),name=ref(''),provider=ref('offline'),model=ref('deepseek-flash'),skill=ref('on_demand'),context=ref('managed'),turns=ref(32),maxRepairs=ref(2),approval=ref(false),busy=ref(false),message=ref('')
function choose(){
 const p=props.profiles.find(x=>x.id===editing.value)
 name.value=p?.name??'';provider.value=p?.config.provider??'offline';model.value=p?.config.model??'deepseek-flash'
 skill.value=p?.config.skillStrategy??'on_demand';context.value=p?.config.contextPolicy??'managed'
 turns.value=p?.config.limits?.maxTurns??32;maxRepairs.value=p?.config.maxRepairs??2;approval.value=!!p?.config.approveWrites
}
async function save(){
 busy.value=true;message.value=''
 try{const old=props.profiles.find(x=>x.id===editing.value)?.config
 const config={...old,provider:provider.value,model:model.value,skillStrategy:skill.value,contextPolicy:context.value,limits:{...old?.limits,maxTurns:turns.value},maxRepairs:maxRepairs.value,approveWrites:approval.value}
 await api('/profiles'+(editing.value?'/'+editing.value:''),editing.value?'PUT':'POST',{name:name.value,config})
 message.value='已保存，后续新运行可使用此版本。';emit('saved')
 }catch(e){message.value=String(e)}finally{busy.value=false}
}
</script><template><form class="panel" @submit.prevent="save"><h2>运行配置</h2><label>选择配置<select v-model="editing" @change="choose"><option value="">创建配置</option><option v-for="p in profiles" :value="p.id">{{p.name}} · v{{p.revision}}</option></select></label>
<div class="inputs"><label>名称<input v-model="name" required maxlength="120"></label><label>Provider<select v-model="provider"><option value="offline">Offline</option><option value="deepseek">DeepSeek</option></select></label><label v-if="provider==='deepseek'">模型 ID<input v-model="model" required maxlength="128"></label></div>
<div class="inputs"><label>Skill 策略<select v-model="skill"><option v-for="s in ['on_demand','eager','disabled']">{{s}}</option></select></label><label>上下文策略<select v-model="context"><option>managed</option><option>full</option></select></label><label>轮数上限<input v-model.number="turns" type="number" min="1" max="200" required></label><label>修复上限<input v-model.number="maxRepairs" type="number" min="0" max="2" required></label></div><label class="check"><input type="checkbox" v-model="approval">写入新产物也需审批</label><div class="actions"><button class="primary" :disabled="busy">保存配置</button><span>{{message}}</span></div></form></template>
