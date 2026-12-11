import {z} from 'zod';

const change=z.object({type:z.literal('modify'),experienceId:z.string().uuid(),request:z.string().trim().min(1).max(2000),reason:z.string().trim().max(500).default('')}).strict();
const create=z.object({type:z.literal('create'),title:z.string().trim().min(1).max(120),request:z.string().trim().min(1).max(2000),reason:z.string().trim().max(500).default('')}).strict();
const planSchema=z.object({actions:z.array(z.discriminatedUnion('type',[change,create])).max(8),response:z.string().trim().max(6000).default('')}).strict();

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
