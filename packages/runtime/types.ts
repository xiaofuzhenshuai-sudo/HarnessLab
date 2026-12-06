import type {Message} from '@earendil-works/pi-ai'
export type {Message}
export interface ToolSpec {
  name: string
  description: string
  inputSchema: Record<string, unknown>
}
export interface Call {id:string; name:string; args: Record<string,unknown>}
export interface Limits {
  maxTurns:number; maxToolCalls:number; maxInputTokens:number; maxOutputTokens:number
  maxSeconds:number; contextWindow:number; retries:number; threshold:number
}
export interface RuntimeUsage {
  turns:number; toolCalls:number; input:number; output:number; cacheRead:number; cacheWrite:number
  estimatedInput:number; estimatedOutput:number; retries:number; compactions:number
}
export type ScriptStep = {tool:string;args:Record<string,unknown>} | {text:string}
export interface RuntimeRequest {
  goal:string; system?:string; tools:ToolSpec[]; provider:'offline'|'deepseek'
  adapter?:'pi'|'reference'; model?:string; baseUrl?:string; thinking?:boolean
  script?:ScriptStep[] | ((history:Message[], index:number)=>ScriptStep)
  messages?:Message[]; usage?:RuntimeUsage; limits?:Partial<Limits>; contextPolicy?:'full'|'managed'
}
export interface RuntimeHooks {
  invoke(call:Call,signal:AbortSignal):Promise<unknown>
  event(type:string,payload:Record<string,unknown>):void
  usage?(totals:RuntimeUsage):void
  checkpoint?(messages:Message[],usage:RuntimeUsage):void|Promise<void>
  intent?(messages:Message[],usage:RuntimeUsage):void|Promise<void>
}
export const emptyUsage = ():RuntimeUsage=>({
  turns:0,toolCalls:0,input:0,output:0,cacheRead:0,cacheWrite:0,estimatedInput:0,estimatedOutput:0,retries:0,compactions:0
})
export class RuntimeError extends Error {
  constructor(readonly code:string){super(code)}
}
