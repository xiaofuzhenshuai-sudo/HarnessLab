import {z} from 'zod';
import {toolNames} from '../../../packages/security/index.ts';
import {existsSync} from 'node:fs';
if(existsSync('.env'))process.loadEnvFile('.env');
const envInt=(key:string,def:number)=>Number(process.env[key]??def);
const lim=z.number().int().positive();
export const limits=z.object({maxTurns:lim.max(200).default(envInt('MAX_TURNS',32)),maxToolCalls:lim.max(300).default(envInt('MAX_TOOL_CALLS',48)),maxInputTokens:lim.max(2000000).default(envInt('MAX_INPUT_TOKENS',200000)),maxOutputTokens:lim.max(128000).default(envInt('MAX_OUTPUT_TOKENS',8192)),maxSeconds:lim.max(3600).default(envInt('MAX_RUN_SECONDS',900)),contextWindow:lim.max(2000000).default(envInt('MODEL_CONTEXT_WINDOW',64000)),threshold:z.number().positive().max(1).default(.72),retries:z.number().int().min(0).max(4).default(1)}).strict();
export const profile=z.object({provider:z.enum(['offline','deepseek']).default('offline'),adapter:z.enum(['pi','reference']).default('pi'),skillStrategy:z.enum(['disabled','eager','on_demand']).default('on_demand'),contextPolicy:z.enum(['managed','full']).default('managed'),model:z.string().max(128).default(process.env.MODEL_ID??'deepseek-flash'),limits:limits.prefault({}),allowlist:z.array(z.enum(toolNames as [string,...string[]])).default(toolNames),maxRepairs:z.number().int().min(0).max(2).default(2),approveWrites:z.boolean().default(false),thinking:z.boolean().default(false),price:z.object({currency:z.string().regex(/^[A-Z]{3}$/),source:z.string().min(1).max(240),effectiveDate:z.iso.date(),input:z.number().nonnegative(),output:z.number().nonnegative(),cacheRead:z.number().nonnegative(),cacheWrite:z.number().nonnegative()}).strict().optional()}).strict();
export type Profile=z.infer<typeof profile>;
export const casesFile='benchmarks/cases/index.json';
export interface Case {id:string;scenario:string;goal:string;inputs:{name:string;sha256:string}[];expectedArtifacts:string[];validator:string;}

