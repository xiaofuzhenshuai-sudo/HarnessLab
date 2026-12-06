type Price={currency:string,input:number,output:number,cacheRead:number,cacheWrite:number}
type BudgetProfile={id:string,config:{provider:string,limits:{maxInputTokens:number,maxOutputTokens:number},price?:Price}}
export function budget(plan:{profileId:string}[],profiles:BudgetProfile[]){
 let plannedTokens=0,known=true
 const costByCurrency:Record<string,number>={}
 for(const s of plan){
   const c=profiles.find(p=>p.id===s.profileId)!.config
   plannedTokens+=c.limits.maxInputTokens+c.limits.maxOutputTokens
   if(c.provider==='offline')continue
   if(!c.price){known=false;continue}
   const unit=c.price
   const maxInput=Math.max(unit.input,unit.cacheRead,unit.cacheWrite)
   costByCurrency[unit.currency]=(costByCurrency[unit.currency]??0)+(c.limits.maxInputTokens*maxInput+c.limits.maxOutputTokens*unit.output)/1e6
 }
 return {plannedTokens,costUpperBound:known&&Object.keys(costByCurrency).length?costByCurrency:null}
}
