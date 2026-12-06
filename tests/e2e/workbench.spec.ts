import {test,expect} from '@playwright/test'
import {mkdirSync} from 'node:fs'
test('submits an offline task, approves writes, downloads verified output and compares two configurations',async({page,request})=>{
 const api='/api/v1'
 const r=await request.post(api+'/profiles',{data:{id:'approval-test',name:'Offline 审批',config:{approveWrites:true}}});expect(r.ok()).toBeTruthy()
 await page.goto('/')
 await page.getByLabel('任务模板').selectOption('review-basic')
 await page.getByLabel('运行配置').selectOption('approval-test')
 mkdirSync('docs/screenshots',{recursive:true})
 await page.screenshot({path:'docs/screenshots/workbench.png'})
 await page.getByRole('button',{name:'启动运行'}).click()
 await expect(page.getByRole('heading',{name:'运行详情'})).toBeVisible()
 const current=page.url();await page.reload()
 for(let i=0;i<2;i++){
   const approve=page.getByRole('button',{name:'批准',exact:true});await expect(approve).toBeVisible({timeout:60000})
   const decision=page.waitForResponse(response=>response.url().endsWith('/decision')&&response.status()===200)
   await approve.click();await decision;await expect(approve).toHaveCount(0)
 }
 await expect(page.getByText('验证通过',{exact:true})).toBeVisible({timeout:90000})
 const doc=page.getByRole('link',{name:/report.md/});expect((await request.get((await doc.getAttribute('href'))!)).status()).toBe(200)
 expect(page.url()).toBe(current)
 const seq=await page.locator('details.event code').allTextContents();expect(new Set(seq).size).toBe(seq.length);expect(seq.length).toBeGreaterThan(15)
 await page.getByRole('link',{name:'评测中心'}).click()
 await page.getByLabel('任务',{exact:true}).selectOption('review-basic')
 for(const cb of await page.getByRole('checkbox').all())await cb.uncheck()
 await page.getByLabel('baseline · Offline',{exact:true}).check()
 await page.getByLabel('managed · Offline',{exact:true}).check()
 await page.getByRole('button',{name:'启动实验'}).click()
 await expect(page.getByText(/· COMPLETED/)).toBeVisible({timeout:120000})
 const json=page.getByRole('link',{name:'导出 JSON'})
 const exp=await (await request.get((await json.getAttribute('href'))!)).json()
 expect(exp.samples).toHaveLength(2);expect(exp.samples.every((s:{passed:boolean})=>s.passed)).toBeTruthy()
 expect(exp.groups.every((g:{valid:number,passed:number})=>g.valid===1&&g.passed===1)).toBeTruthy()
})
