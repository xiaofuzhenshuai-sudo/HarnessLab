import {describe,it,expect} from 'vitest'
import {aggregate,csv,schedule,type Sample} from '../../packages/eval/src/metrics.ts'
const sample:Sample={caseId:'a',profileId:'p',repetition:1,status:'FAILED',runId:'r',startedAt:'2026-01-01',durationMs:60,passed:false}
describe('experiment metrics',()=>{
 it('counts a started failure and excludes cancellation or a missing start',()=>{
 const [g]=aggregate([sample,{...sample,status:'SUCCEEDED',passed:true,durationMs:40},{...sample,status:'CANCELLED'},{...sample,startedAt:null,status:'SUBMISSION_FAILED'}])
 expect(g).toMatchObject({valid:2,planned:4,passed:1,cancelled:1,notStarted:1,successRate:.5,meanMs:50,medianMs:50,p95Ms:60})})
 it('uses null for undefined measurements',()=>{const [g]=aggregate([{...sample,startedAt:null}]);expect(g.meanMs).toBeNull();expect(g.successRate).toBeNull();expect(g.checkRate).toBeNull()})
 it('interleaves arms while preserving each repeat',()=>{const rows=schedule(['a','b'],['X','Y'],2);expect(rows.length).toBe(8);expect(rows[2].profileId).toBe('Y');expect(rows[4].profileId).toBe('Y')})
 it('escapes csv cell quotes and formula prefixes',()=>{expect(csv([{...sample,reason:'=1,"x"'}])).toContain('"\'=1,""x"""')})
})
