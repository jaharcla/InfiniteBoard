import {z} from 'zod';

const change=z.object({type:z.literal('modify'),experienceId:z.string().uuid(),request:z.string().trim().min(1).max(2000),reason:z.string().trim().max(500).default('')}).strict();
const create=z.object({type:z.literal('create'),title:z.string().trim().min(1).max(120),request:z.string().trim().min(1).max(2000),reason:z.string().trim().max(500).default('')}).strict();
const resource=z.object({name:z.string().trim().regex(/^[a-z][a-z0-9-]{0,47}$/),api:z.enum(['workspace-files','workspace-data','workspace-services','workspace-events']),keyPrefix:z.string().trim().min(1).max(180).optional(),namespace:z.string().trim().min(1).max(80).optional(),serviceId:z.string().trim().min(1).max(180).optional(),eventType:z.string().trim().min(1).max(100).optional(),format:z.string().trim().min(1).max(100),schemaVersion:z.coerce.number().int().min(1).max(100),fields:z.array(z.object({name:z.string().trim().min(1).max(64),type:z.enum(['string','integer','number','boolean','object','array','any']),required:z.boolean()}).strict()).max(32)}).strict().superRefine((value,ctx)=>{
 const required={ 'workspace-files':'keyPrefix','workspace-data':'namespace','workspace-services':'serviceId','workspace-events':'eventType'}[value.api];
 if(!value[required])ctx.addIssue({code:'custom',path:[required],message:value.api+' resource needs '+required+'.'});
});
const sharedIntegration=z.object({kind:z.literal('infiniteboard/shared-integration@1'),summary:z.string().trim().min(1).max(800),resources:z.array(resource).min(1).max(8),targets:z.array(z.object({actionIndex:z.coerce.number().int().min(0).max(7),reads:z.array(z.string().trim().min(1).max(48)).max(8),writes:z.array(z.string().trim().min(1).max(48)).max(8)}).strict()).min(2).max(8),flows:z.array(z.object({fromAction:z.coerce.number().int().min(0).max(7),toAction:z.coerce.number().int().min(0).max(7),resource:z.string().trim().min(1).max(48),behavior:z.string().trim().min(1).max(300)}).strict()).min(1).max(24),invariants:z.array(z.string().trim().min(1).max(300)).max(10)}).strict();
const coordination=z.object({mode:z.enum(['independent','shared-contract']),contract:sharedIntegration.optional()}).strict();
const planSchema=z.object({actions:z.array(z.discriminatedUnion('type',[change,create])).max(8),coordination:coordination.optional(),response:z.string().trim().max(6000).default('')}).strict().superRefine((plan,ctx)=>{
 const mode=plan.coordination?.mode||'independent',contract=plan.coordination?.contract;
 if(plan.actions.length>1&&!plan.coordination)ctx.addIssue({code:'custom',path:['coordination'],message:'Multi-app plans must declare a coordination mode.'});
 if(mode==='shared-contract'&&!contract)ctx.addIssue({code:'custom',path:['coordination','contract'],message:'Shared coordination needs an integration contract.'});
 if(mode==='independent'&&contract)ctx.addIssue({code:'custom',path:['coordination','contract'],message:'Independent changes cannot include a shared integration contract.'});
 if(!contract)return;
 if(plan.actions.length<2)ctx.addIssue({code:'custom',path:['actions'],message:'A shared integration contract needs multiple target actions.'});
 const resourceNames=new Set(contract.resources.map(item=>item.name)),targets=new Map();
 if(resourceNames.size!==contract.resources.length)ctx.addIssue({code:'custom',path:['coordination','contract','resources'],message:'Shared resource names must be unique.'});
 for(const [index,target] of contract.targets.entries()){
  if(target.actionIndex>=plan.actions.length)ctx.addIssue({code:'custom',path:['coordination','contract','targets',index,'actionIndex'],message:'Target assignment references an unknown action.'});
  if(targets.has(target.actionIndex))ctx.addIssue({code:'custom',path:['coordination','contract','targets',index,'actionIndex'],message:'Each action needs one target assignment.'});
  for(const name of [...target.reads,...target.writes])if(!resourceNames.has(name))ctx.addIssue({code:'custom',path:['coordination','contract','targets',index],message:'Target assignment references an unknown resource.'});
  targets.set(target.actionIndex,target);
 }
 for(let index=0;index<plan.actions.length;index++)if(!targets.has(index))ctx.addIssue({code:'custom',path:['coordination','contract','targets'],message:'Every action needs a target assignment.'});
 for(const [index,flow] of contract.flows.entries()){
  if(flow.fromAction>=plan.actions.length||flow.toAction>=plan.actions.length||flow.fromAction===flow.toAction){ctx.addIssue({code:'custom',path:['coordination','contract','flows',index],message:'Flow must connect two different planned actions.'});continue}
  if(!resourceNames.has(flow.resource)){ctx.addIssue({code:'custom',path:['coordination','contract','flows',index,'resource'],message:'Flow references an unknown resource.'});continue}
  if(!targets.get(flow.fromAction)?.writes.includes(flow.resource)||!targets.get(flow.toAction)?.reads.includes(flow.resource))ctx.addIssue({code:'custom',path:['coordination','contract','flows',index],message:'Flow source must write the resource and its destination must read it.'});
 }
});

export function parseOperationPlan(value,allowedExperienceIds){
 let text=String(value??'').trim();
 if(!text||text.length>30000)throw new Error('The operation planner returned an empty or oversized plan.');
 text=text.replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
 let parsed;
 try{parsed=JSON.parse(text)}catch{
  const first=text.indexOf('{'),last=text.lastIndexOf('}');
  if(first<0||last<=first)throw new Error('The operation planner did not return valid JSON.');
  try{parsed=JSON.parse(text.slice(first,last+1))}catch{throw new Error('The operation planner did not return valid JSON.')}
 }
 const plan=planSchema.parse(parsed),allowed=new Set(allowedExperienceIds),seen=new Set();
 for(const action of plan.actions){
  if(action.type!=='modify')continue;
  if(!allowed.has(action.experienceId))throw new Error('The operation planner selected an experience outside the authorized scope.');
  if(seen.has(action.experienceId))throw new Error('The operation planner selected an experience more than once.');
  seen.add(action.experienceId);
 }
 return plan;
}

const escapePattern=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export function mentionedExperiences(prompt,experiences,excludeId){
 const text=String(prompt??''),result=[];
 for(const app of experiences){
  if(app.id===excludeId)continue;
  const title=String(app.title??''),short=title.split(/\s+[—–|:]\s+|\s+-\s+/)[0].trim();
  const aliases=[...new Set([title,short].filter(value=>value.length>=4))];
  const found=aliases.some(alias=>new RegExp('(^|[^\\p{L}\\p{N}_])'+escapePattern(alias)+'(?=$|[^\\p{L}\\p{N}_])','iu').test(text));
  if(found)result.push(app);
 }
 return result;
}
