import type {ScriptStep} from '../../../packages/runtime/types.ts';
/** Deterministic test transport plan. The online adapter receives only goal, schemas and skill metadata. */
export function offlineSteps(validator:string,files:{name:string}[],skillStrategy:string,availableSkills:string[],repair=false):ScriptStep[]{
  const call=(name:string,args:Record<string,unknown>={}):ScriptStep=>({tool:'mcp__workspace__'+name,args});
  const actions=(...names:string[])=>names.map(action=>call('run_report_action',{action}));
  const omitReport = validator==='sales' && process.env.HARNESS_TEST_MODE==='1' && process.env.HARNESS_TEST_OMIT_FINAL==='1';
  if(omitReport && repair)return [...actions('write_sales_report'),{text:'Missing report submitted for verification.'}];
  const steps:ScriptStep[]=[call('list_inputs')];
  const addSkill=(name:string)=>{if(skillStrategy==='on_demand' && availableSkills.includes(name))steps.push({tool:'activate_skill',args:{name}})};
  if(validator!=='review'){
    addSkill('sales-analysis');const sample=files.find(f=>/\.(csv|xlsx)$/i.test(f.name));if(sample)steps.push(call('inspect_table',{file:sample.name}));
    steps.push(...actions('clean_sales','summarize_sales'));
    if(!omitReport)steps.push(...actions('write_sales_report'));
  }
  if(validator!=='sales'){
    addSkill('document-review');const sample=files.find(f=>/\.(md|docx|txt)$/i.test(f.name));if(sample)steps.push(call('inspect_document',{file:sample.name}));
    steps.push(...actions('merge_items','write_review'));
  }
  if(validator==='combined'){addSkill('report-assembly');steps.push(...actions('assemble_manifest','write_overview'))}
  steps.push(call('list_artifacts'),{text:repair?'Corrections submitted for independent verification.':'Outputs submitted for independent verification.'});return steps;
}
