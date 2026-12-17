import {Store,now} from './db.ts';
import {Fault} from '../../../packages/security/index.ts';
const allowed:Record<string,string[]>={
  QUEUED:['RUNNING','CANCELLED'],RUNNING:['WAITING_APPROVAL','VERIFYING','RETRY_WAIT','INTERRUPTED','NEEDS_RECONCILIATION','FAILED','CANCELLED','BUDGET_EXCEEDED'],
  WAITING_APPROVAL:['RUNNING','INTERRUPTED','CANCELLED','BUDGET_EXCEEDED','FAILED'],RETRY_WAIT:['RUNNING','INTERRUPTED','FAILED','BUDGET_EXCEEDED','CANCELLED'],
  VERIFYING:['RUNNING','INTERRUPTED','SUCCEEDED','FAILED','CANCELLED','BUDGET_EXCEEDED'],
  INTERRUPTED:['RECOVERING','NEEDS_RECONCILIATION','CANCELLED'],RECOVERING:['INTERRUPTED','QUEUED','NEEDS_RECONCILIATION'], NEEDS_RECONCILIATION:['CANCELLED']
};
export const active=['RUNNING','VERIFYING','WAITING_APPROVAL','RETRY_WAIT','RECOVERING'];
export function transition(store:Store,key:string,status:string,error:string|null=null,owner?:string){
  const r=store.run(key);
  if(owner&&r.owner!==owner)throw new Fault('LEASE_LOST',409);
  if(!allowed[r.status]?.includes(status))throw new Fault('UNSAFE_TRANSITION',409);
  const held=active.includes(status),ended=['SUCCEEDED','FAILED','CANCELLED','BUDGET_EXCEEDED'].includes(status)?now():null;
  if(!store.set('UPDATE runs SET status=?,revision=revision+1,errorCode=?,endedAt=?,owner=?,lease=? WHERE id=? AND revision=?',status,error,ended,held?r.owner:null,held?r.lease:null,key,r.revision).changes)throw new Fault('STATE_CONFLICT',409);
  if (ended) {
    store.set("UPDATE approvals SET state='cancelled',decidedAt=coalesce(decidedAt,?) WHERE runId=? AND state IN ('pending','approve')", ended, key);
  }
  store.event(key,'run.state',{status,errorCode:error});
}
export function faultPoint(point:string){
  if(process.env.HARNESS_TEST_MODE==='1'&&process.env.HARNESS_TEST_CRASH===point)process.kill(process.pid,'SIGKILL');
}
