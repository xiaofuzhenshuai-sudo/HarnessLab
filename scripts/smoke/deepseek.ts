import {runRuntime} from '../../packages/runtime/index.ts'
if(!process.env.DEEPSEEK_API_KEY){console.error('BLOCKED DeepSeek smoke requires DEEPSEEK_API_KEY');process.exit(2)}
let calls=0
const out=await runRuntime({provider:'deepseek',model:process.env.MODEL_ID??'deepseek-flash',baseUrl:process.env.DEEPSEEK_BASE_URL,
  goal:'Use the byte_length tool to measure 上海; reply with the exact byte count.',
  limits:{maxTurns:3,maxToolCalls:2,maxInputTokens:6000,maxOutputTokens:1024,maxSeconds:45,retries:0},
  tools:[{name:'byte_length',description:'Measure UTF-8 bytes',inputSchema:{type:'object',properties:{text:{type:'string'}},required:['text'],additionalProperties:false}}]
},{event(type,payload){if(type==='model.response')console.log(type,JSON.stringify({usage:payload.usage,reason:payload.reason}))},invoke:async({args})=>{calls++;return Buffer.byteLength(String(args.text))}},new AbortController().signal)
if(!calls||out.usage.turns<2||!out.text.includes('6'))throw Error('No validated tool round trip')
console.log(JSON.stringify({calls,usage:out.usage,passed:true}))
