import {defineConfig} from '@playwright/test'
import {mkdtempSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const port=process.env.HARNESS_E2E_PORT||'4358'
export default defineConfig({
 testDir:'./tests/e2e',workers:1,timeout:240_000,expect:{timeout:15_000},reporter:'list',
 use:{actionTimeout:15000,baseURL:'http://127.0.0.1:'+port,headless:true,trace:'retain-on-failure',viewport:{width:1400,height:920},
 channel:process.platform==='win32'&&existsSync('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe')?'msedge':undefined},
 webServer:{command:'node --import tsx apps/api/src/main.ts',url:'http://127.0.0.1:'+port+'/api/v1/health',reuseExistingServer:false,timeout:60000,
 env:{PORT:port,DATA_DIR:mkdtempSync(join(tmpdir(),'harness-e2e-')),MODEL_PROVIDER:'offline',DEEPSEEK_API_KEY:''}}
})
