import { it,expect } from 'vitest'
import { evaluatePolicy } from '../../packages/eval/src/security-experiment.ts'
it('checks every policy canary without executing either arm',()=>{
 const rows=evaluatePolicy()
 expect(new Set(rows.map(r=>r.caseId)).size).toBeGreaterThanOrEqual(8)
 expect(rows.filter(r=>r.mode==='enforced'&&r.allowed!==r.expectedAllowed)).toEqual([])
 expect(rows.every(r=>!r.executed)).toBe(true)
 expect(rows.some(r=>!r.expectedAllowed&&r.allowed&&r.mode==='decision-only')).toBe(true)
})
