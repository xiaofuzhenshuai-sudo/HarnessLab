import { readFileSync } from 'node:fs'
import { checkTool,checkName } from '../../security/index.ts'

type Canary = { id:string,kind:'tool'|'name',name:string,args?:Record<string,unknown>,allowed:boolean }
export function evaluatePolicy(){
  const cases=JSON.parse(readFileSync(new URL('../../../benchmarks/security/cases.json',import.meta.url),'utf8')) as Canary[]
  const allowlist=['mcp__workspace__list_inputs','mcp__workspace__list_artifacts']
  return cases.flatMap(c=>['decision-only','enforced'].map(mode=>{
    let allowed=true
    if(mode==='enforced'){
      try{
        if(c.kind==='tool') checkTool(allowlist,c.name,c.args??{})
        else checkName(c.name)
      }catch{allowed=false}
    }
    return {experiment:'E6',caseId:c.id,mode,expectedAllowed:c.allowed,allowed,executed:false}
  }))
}
