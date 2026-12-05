import {mkdtempSync,mkdirSync,rmSync,writeFileSync,symlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {afterEach,expect,it} from 'vitest'
import {scanSkills,SkillSession} from '../../packages/skills/index.ts'
const dirs:string[]=[]
function fixture(raw='---\nname: sample\ndescription: sample task guide\n---\nbody-sentinel'){
  const root=mkdtempSync(join(tmpdir(),'hl-skill-'));dirs.push(root)
  const path=join(root,'sample')
  mkdirSync(join(path,'references'),{recursive:true});writeFileSync(join(path,'SKILL.md'),raw)
  writeFileSync(join(path,'references','fields.md'),'fields-sentinel')
  return {root,path}
}
afterEach(()=>{for(const d of dirs.splice(0))rmSync(d,{force:true,recursive:true})})
it('loads all three shipped skill manifests and references',()=>{
  const skills=scanSkills('skills')
  expect(skills.map(s=>s.name)).toEqual(['document-review','report-assembly','sales-analysis'])
  for(const s of skills){expect(s.hash).toMatch(/^[0-9a-f]{64}$/);expect(Object.keys(s.resources)).toHaveLength(1)}
})
it('reveals instructions only after activation and avoids duplicate injection',()=>{
  const s=new SkillSession(scanSkills(fixture().root),'on_demand')
  expect(s.prompt).not.toContain('body-sentinel')
  expect(s.prompt).not.toContain('fields-sentinel')
  expect(s.invoke('activate_skill',{name:'sample'})).toMatchObject({body:'body-sentinel'})
  expect(s.invoke('activate_skill',{name:'sample'})).toMatchObject({alreadyActive:true,estimatedTokens:0})
  expect(s.active).toEqual(['sample'])
})
it('reads frozen resources and detects changed content at rescan',()=>{
  const f=fixture(),old=scanSkills(f.root),sess=new SkillSession(old,'eager')
  writeFileSync(join(f.path,'references','fields.md'),'changed')
  expect(sess.prompt).toContain('body-sentinel')
  expect(sess.invoke('read_skill_resource',{name:'sample',path:'references/fields.md'})).toMatchObject({text:'fields-sentinel'})
  expect(scanSkills(f.root)[0].hash).not.toBe(old[0].hash)
})
it('keeps disabled skills out of the prompt and tool set',()=>{
  const s=new SkillSession(scanSkills(fixture().root),'disabled')
  expect(s.tools).toEqual([]);expect(s.prompt).toBe('')
  expect(()=>s.invoke('activate_skill',{name:'sample'})).toThrow('DENIED')
})
it('requires activation and an exact frozen resource name',()=>{
  const s=new SkillSession(scanSkills(fixture().root),'on_demand')
  expect(()=>s.invoke('read_skill_resource',{name:'sample',path:'references/fields.md'})).toThrow()
  s.invoke('activate_skill',{name:'sample'})
  for(const path of ['../SKILL.md','__proto__','D:/fake.txt','scripts/main.py'])
    expect(()=>s.invoke('read_skill_resource',{name:'sample',path})).toThrow()
})
it.each([
  ['wrong directory','name: other\ndescription: guide'],['duplicate key','name: sample\nname: sample\ndescription: d'],
  ['custom tag','name: sample\ndescription: !shell boom'],['empty description','name: sample\ndescription: ""'],
  ['alias','name: &n sample\ndescription: *n']
])('rejects invalid frontmatter: %s',(_case,front)=>expect(()=>scanSkills(fixture('---\n'+front+'\n---\nguide').root)).toThrow())
it('rejects oversized files',()=>{
  const f=fixture();writeFileSync(join(f.path,'references','big.md'),'X'.repeat(65537));expect(()=>scanSkills(f.root)).toThrow()
})
it('rejects invalid UTF-8 resources',()=>{
  const f=fixture();writeFileSync(join(f.path,'references','bad.md'),Buffer.from([255]));expect(()=>scanSkills(f.root)).toThrow()
})
it('rejects junctions in skill references',()=>{
  const f=fixture(),external=fixture()
  symlinkSync(external.path,join(f.path,'references','bridge'),process.platform==='win32'?'junction':'dir')
  expect(()=>scanSkills(f.root)).toThrow('UNSAFE')
})
