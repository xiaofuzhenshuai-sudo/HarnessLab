import {readFileSync} from 'node:fs'
import {it,expect} from 'vitest'
import {aggregate} from '../../packages/eval/src/metrics.ts'
import {budget} from '../../packages/eval/src/budget.ts'
const data=(id:string)=>JSON.parse(readFileSync('docs/experiments/raw/'+id+'.json','utf8')).data
it('can independently recompute aggregates from each delivered experiment',()=>{
 for(const id of ['E1','E2','E3','E4']){
   const exp=data(id);expect(aggregate(exp.samples)).toEqual(exp.groups)
   expect(exp.samples.map((s:any)=>s.runId).every((id:string)=>/^[a-f0-9-]{36}$/.test(id))).toBeTruthy()
 }
})
it('records selective activation, compaction, and a bounded repair in separate real samples',()=>{
 expect(data('E1').samples.map((s:any)=>s.activations)).toEqual([0,1])
 expect(data('E2').samples.map((s:any)=>s.activations)).toEqual([0,1])
 expect(data('E3').samples[0].compactions).toBe(0);expect(data('E3').samples[1].compactions).toBeGreaterThan(0)
 expect(data('E4').samples.map((s:any)=>s.validations)).toEqual([[false],[false,true]])
})
it('preserves separation of reruns and reconciliation on a shared run ID',()=>{
 const [rerun,resume]=data('E5');expect(rerun.originalRunId).not.toBe(rerun.finalRunId);expect(resume.originalRunId).toBe(resume.finalRunId)
 expect(resume.passed&&rerun.passed).toBe(true);expect(resume.reusedOrReconciled).toBeGreaterThan(0)
 expect(resume.repeatedOutputNamesAcrossWorkspaces).toBe(0)
})
it('quotes a conservative token cost by currency and keeps missing prices unknown',()=>{
 const profile={id:'a',config:{provider:'deepseek',limits:{maxInputTokens:1e6,maxOutputTokens:2e6},price:{currency:'CNY',input:2,output:8,cacheRead:1,cacheWrite:4}}}
 expect(budget([{profileId:'a'}],[profile])).toEqual({plannedTokens:3e6,costUpperBound:{CNY:20}})
 expect(budget([{profileId:'b'}],[{id:'b',config:{provider:'deepseek',limits:profile.config.limits}}]).costUpperBound).toBeNull()
})
