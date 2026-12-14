import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import {mkdirSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {z} from 'zod';

const ident=z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,47}$/);
const fieldMap=z.record(ident,ident).refine(value=>Object.keys(value).length>0&&Object.keys(value).length<=32);
const inputField=z.object({
 type:z.enum(['string','integer','number','boolean']),
 required:z.boolean().optional().default(true),
 min:z.number().finite().optional(),
 max:z.number().finite().optional(),
 maxLength:z.number().int().min(0).max(8192).optional(),
 enum:z.array(z.string().max(256)).max(50).optional()
}).strict().superRefine((field,ctx)=>{
 if(field.min!==undefined&&field.max!==undefined&&field.min>field.max)ctx.addIssue({code:'custom',message:'min must not exceed max'});
 if(field.enum&&field.type!=='string')ctx.addIssue({code:'custom',message:'enum is only supported for string inputs'});
 if((field.min!==undefined||field.max!==undefined)&&!['integer','number'].includes(field.type))ctx.addIssue({code:'custom',message:'min and max require numeric input'});
 if(field.maxLength!==undefined&&field.type!=='string')ctx.addIssue({code:'custom',message:'maxLength requires string input'});
});
const column=z.object({
 name:ident,
 type:z.enum(['text','integer','real','boolean']),
 primaryKey:z.boolean().optional().default(false),
 notNull:z.boolean().optional().default(false),
 unique:z.boolean().optional().default(false),
 default:z.union([z.string().max(500),z.number().finite(),z.boolean(),z.null()]).optional()
}).strict().superRefine((item,ctx)=>{
 if(item.primaryKey&&!['text','integer'].includes(item.type))ctx.addIssue({code:'custom',message:'Primary keys must be text or integer'});
 if(item.primaryKey&&item.default===null)ctx.addIssue({code:'custom',message:'Primary keys cannot default to null'});
 if(item.default!==undefined&&item.default!==null){
  const valid=item.type==='text'?typeof item.default==='string':item.type==='integer'?Number.isSafeInteger(item.default):item.type==='real'?typeof item.default==='number':typeof item.default==='boolean';
  if(!valid)ctx.addIssue({code:'custom',message:'Column default does not match its type'});
 }
});
const filter=z.object({column:ident,param:ident,operator:z.enum(['eq','ne','lt','lte','gt','gte','contains'])}).strict();
const order=z.object({column:ident,direction:z.enum(['asc','desc']).optional().default('asc')}).strict();
const aggregate=z.object({fn:z.enum(['count','sum','avg','min','max']),column:ident,as:ident}).strict();
const operation=z.discriminatedUnion('type',[
 z.object({type:z.literal('insert'),table:ident,values:fieldMap}).strict(),
 z.object({type:z.literal('select'),table:ident,columns:z.array(ident).min(1).max(32).optional(),where:z.array(filter).max(16).optional().default([]),orderBy:z.array(order).max(4).optional().default([]),limit:z.number().int().min(1).max(100).optional(),limitParam:ident.optional()}).strict(),
 z.object({type:z.literal('update'),table:ident,values:fieldMap,where:z.array(filter).min(1).max(16),limit:z.number().int().min(1).max(100).optional()}).strict(),
 z.object({type:z.literal('delete'),table:ident,where:z.array(filter).min(1).max(16),limit:z.number().int().min(1).max(100).optional()}).strict(),
 z.object({type:z.literal('aggregate'),table:ident,groupBy:z.array(ident).max(8).optional().default([]),aggregates:z.array(aggregate).min(1).max(8),where:z.array(filter).max(16).optional().default([]),limit:z.number().int().min(1).max(100).optional()}).strict()
]);
const foreignKey=z.object({columns:z.array(ident).min(1).max(4),table:ident,referencedColumns:z.array(ident).min(1).max(4),onDelete:z.enum(['cascade','setNull','restrict','noAction']).optional().default('noAction')}).strict();
const table=z.object({
 name:ident,
 columns:z.array(column).min(1).max(32),
 foreignKeys:z.array(foreignKey).max(16).optional().default([]),
 indexes:z.array(z.object({columns:z.array(ident).min(1).max(8),unique:z.boolean().optional().default(false)}).strict()).max(16).optional().default([])
}).strict();
const serviceFunction=z.object({name:ident,description:z.string().max(240).optional().default(''),input:z.record(ident,inputField).refine(value=>Object.keys(value).length<=64).optional().default({}),operation}).strict();
const service=z.object({name:ident,description:z.string().max(240).optional().default(''),functions:z.array(serviceFunction).min(1).max(32)}).strict();
const backendSchema=z.object({tables:z.array(table).max(32).optional().default([]),services:z.array(service).max(32).optional().default([])}).strict();
const sqliteType={text:'TEXT',integer:'INTEGER',real:'REAL',boolean:'INTEGER'};
const sqlName=value=>'"'+value.replaceAll('"','""')+'"';
const key=(value)=>value.toLowerCase();
const fail=message=>{throw Object.assign(new Error(message),{status:400})};

function requireReference(name,values,label){if(!values.has(key(name)))fail('Unknown '+label+': '+name)}
function operationReferences(op,inputs,tables){
 const target=tables.get(key(op.table));if(!target)fail('Service operation references an undeclared table: '+op.table);
 const columns=new Map(target.columns.map(item=>[key(item.name),item]));
 const inputNames=new Map(Object.keys(inputs).map(name=>[key(name),name]));
 const compatible=(column,spec)=>column.type==='text'?spec.type==='string':column.type==='boolean'?spec.type==='boolean':['integer','real'].includes(column.type)&&['integer','number'].includes(spec.type);
 const checkColumn=name=>requireReference(name,columns,'column');
 const checkParam=name=>requireReference(name,inputNames,'input');
 const checkFieldMap=map=>{for(const [columnName,paramName] of Object.entries(map)){checkColumn(columnName);checkParam(paramName);if(!compatible(columns.get(key(columnName)),inputs[inputNames.get(key(paramName))]))fail('Input type does not match column: '+columnName)}};
 const checkFilters=filters=>{for(const item of filters){checkColumn(item.column);checkParam(item.param);const col=columns.get(key(item.column)),spec=inputs[inputNames.get(key(item.param))];if(item.operator==='contains'&&(col.type!=='text'||spec.type!=='string'))fail('contains requires text input and column');if(item.operator!=='contains'&&!compatible(col,spec))fail('Filter input type does not match column: '+item.column)}};
 if(op.type==='insert')checkFieldMap(op.values);
 if(op.type==='select'){
  for(const name of op.columns||[])checkColumn(name);
  checkFilters(op.where);
  for(const item of op.orderBy)checkColumn(item.column);
  if(op.limitParam){checkParam(op.limitParam);if(inputs[inputNames.get(key(op.limitParam))].type!=='integer')fail('limitParam must be an integer input')}
 }
 if(op.type==='update'){checkFieldMap(op.values);checkFilters(op.where)}
 if(op.type==='delete')checkFilters(op.where);
 if(op.type==='aggregate'){
  for(const name of op.groupBy)checkColumn(name);
  checkFilters(op.where);
  for(const item of op.aggregates){if(item.fn!=='count'&&!['integer','real'].includes(columns.get(key(item.column))?.type))fail(item.fn+' requires a numeric column');else checkColumn(item.column)}
 }
}

export function normalizeBackend(value){
 if(value===undefined||value===null)return undefined;
 const parsed=backendSchema.safeParse(value);
 if(!parsed.success)fail('Invalid backend definition: '+parsed.error.issues.slice(0,8).map(issue=>(issue.path.length?issue.path.join('.')+': ':'')+issue.message).join('; '));
 const result=parsed.data;
 if(Buffer.byteLength(JSON.stringify(result))>262144)fail('Backend definition exceeds 256 KB');
 const tables=new Map();
 for(const item of result.tables){
  if(tables.has(key(item.name)))fail('Duplicate backend table: '+item.name);
  const columns=new Map();let primaryKeys=0;
  for(const col of item.columns){if(columns.has(key(col.name)))fail('Duplicate column in '+item.name+': '+col.name);columns.set(key(col.name),col);if(col.primaryKey)primaryKeys++}
  if(primaryKeys!==1)fail('Each backend table needs exactly one primary key: '+item.name);
  for(const index of item.indexes)for(const name of index.columns)requireReference(name,columns,'index column');
  for(const fk of item.foreignKeys){if(fk.columns.length!==1||fk.referencedColumns.length!==1)fail('Foreign keys currently support one primary-key column');for(const name of fk.columns)requireReference(name,columns,'foreign-key column')}
  tables.set(key(item.name),item);
 }
 const services=new Map();
 for(const item of result.services){
  if(services.has(key(item.name)))fail('Duplicate backend service: '+item.name);
  services.set(key(item.name),item);
  const functions=new Set();
  for(const fn of item.functions){if(functions.has(key(fn.name)))fail('Duplicate function in '+item.name+': '+fn.name);functions.add(key(fn.name));operationReferences(fn.operation,fn.input,tables)}
 }
 for(const item of result.tables)for(const fk of item.foreignKeys){
  const target=tables.get(key(fk.table));if(!target)fail('Foreign key references an undeclared table: '+fk.table);
  const targetColumns=new Map(target.columns.map(col=>[key(col.name),col]));
  fk.referencedColumns.forEach((name,index)=>{requireReference(name,targetColumns,'referenced column');if(!targetColumns.get(key(name)).primaryKey)fail('Foreign keys must reference a primary key column');const local=item.columns.find(col=>key(col.name)===key(fk.columns[index]));if(local.type!==targetColumns.get(key(name)).type)fail('Foreign-key column types must match')});
  if(fk.onDelete==='setNull')for(const name of fk.columns)if(item.columns.find(col=>key(col.name)===key(name)).notNull)fail('SET NULL foreign keys cannot use not-null columns');
 }
 return result;
}

const sqlDefault=value=>value===null?'NULL':typeof value==='string'?"'"+value.replaceAll("'","''")+"'":typeof value==='boolean'?(value?'1':'0'):String(value);
const contentHash=value=>createHash('sha256').update(value).digest('hex').slice(0,24);
const indexName=(tableName,columns,unique)=>'ib_'+(unique?'u_':'i_')+contentHash(tableName+'\0'+columns.join('\0'));

function tableInfo(db,name){return db.prepare('PRAGMA table_info('+sqlName(name)+')').all()}
function createTable(db,item){
 const columns=item.columns.map(col=>{
  let sql=sqlName(col.name)+' '+sqliteType[col.type];
  if(col.primaryKey)sql+=' PRIMARY KEY NOT NULL';
  else if(col.notNull)sql+=' NOT NULL';
  if(col.unique)sql+=' UNIQUE';
  if(col.default!==undefined)sql+=' DEFAULT '+sqlDefault(col.default);
  return sql;
 });
 for(const fk of item.foreignKeys){
  const action={cascade:'CASCADE',setNull:'SET NULL',restrict:'RESTRICT',noAction:'NO ACTION'}[fk.onDelete];
  columns.push('FOREIGN KEY ('+fk.columns.map(sqlName).join(',')+') REFERENCES '+sqlName(fk.table)+' ('+fk.referencedColumns.map(sqlName).join(',')+') ON DELETE '+action);
 }
 db.exec('CREATE TABLE '+sqlName(item.name)+' ('+columns.join(',')+')');
}
function ensureSchema(db,manifest,{transaction=true}={}){
 const changes=[];
 if(transaction)db.exec('BEGIN IMMEDIATE');
 try{
  for(const item of manifest.tables){
   const existing=db.prepare("SELECT type FROM sqlite_master WHERE name=? COLLATE NOCASE").get(item.name);
   if(existing&&existing.type!=='table')fail('Backend schema name is already used by a non-table: '+item.name);
   if(!existing){createTable(db,item);changes.push({table:item.name,change:'create-table'});continue}
   const info=tableInfo(db,item.name),existingColumns=new Map(info.map(col=>[key(col.name),col]));
   for(const col of item.columns){
    const old=existingColumns.get(key(col.name));
    if(!old){
     if(col.primaryKey)fail('Migrations cannot add a primary key to an existing table: '+item.name+'.'+col.name);
     if(col.notNull&&col.default===undefined)fail('A required new column needs a default to preserve existing rows: '+item.name+'.'+col.name);
     let sql='ALTER TABLE '+sqlName(item.name)+' ADD COLUMN '+sqlName(col.name)+' '+sqliteType[col.type];
     if(col.notNull)sql+=' NOT NULL';if(col.default!==undefined)sql+=' DEFAULT '+sqlDefault(col.default);
     db.exec(sql);changes.push({table:item.name,change:'add-column',column:col.name});continue;
    }
    if(String(old.type).toUpperCase()!==sqliteType[col.type])fail('Migrations cannot change a column type: '+item.name+'.'+col.name);
    if(col.primaryKey&&!old.pk)fail('Migrations cannot add a primary key to an existing column: '+item.name+'.'+col.name);
    if(col.notNull&&!old.notnull)fail('Migrations cannot make an existing nullable column required: '+item.name+'.'+col.name);
   }
   for(const fk of item.foreignKeys){
    const present=db.prepare('PRAGMA foreign_key_list('+sqlName(item.name)+')').all().some(row=>key(row.table)===key(fk.table)&&fk.columns.some((name,index)=>key(row.from)===key(name)&&key(row.to)===key(fk.referencedColumns[index])));
    if(!present)fail('Adding foreign keys to an existing table requires a reviewed table migration: '+item.name);
   }
  }
  for(const item of manifest.tables){
   for(const fk of item.foreignKeys){
    const targetColumns=new Map(tableInfo(db,fk.table).map(col=>[key(col.name),col]));
    for(const name of fk.referencedColumns)requireReference(name,targetColumns,'referenced database column');
   }
   const info=new Map(tableInfo(db,item.name).map(col=>[key(col.name),col]));
   for(const col of item.columns)if(col.unique){
    const unique=db.prepare('PRAGMA index_list('+sqlName(item.name)+')').all().some(index=>index.unique&&db.prepare('PRAGMA index_info('+sqlName(index.name)+')').all().some(value=>key(value.name)===key(col.name)));
    if(!unique){const name=indexName(item.name,[col.name],true);db.exec('CREATE UNIQUE INDEX '+sqlName(name)+' ON '+sqlName(item.name)+' ('+sqlName(col.name)+')');changes.push({table:item.name,change:'add-unique-index',column:col.name})}
   }
   for(const index of item.indexes){
    const name=indexName(item.name,index.columns,index.unique),exists=db.prepare('SELECT 1 FROM sqlite_master WHERE type="index" AND name=?').get(name);
    if(!exists){db.exec('CREATE '+(index.unique?'UNIQUE ':'')+'INDEX '+sqlName(name)+' ON '+sqlName(item.name)+' ('+index.columns.map(sqlName).join(',')+')');changes.push({table:item.name,change:'add-index',columns:index.columns})}
   }
  }
  if(transaction)db.exec('COMMIT');return changes;
 }catch(error){if(transaction)try{db.exec('ROLLBACK')}catch{}throw error}
}

function validateInput(definition,value){
 if(value===undefined||value===null)value={};
 if(typeof value!=='object'||Array.isArray(value))fail('Service input must be an object');
 const fields=definition||{};
 for(const name of Object.keys(value))if(!Object.hasOwn(fields,name))fail('Unexpected service input: '+name);
 const result={};
 for(const [name,spec] of Object.entries(fields)){
  if(!Object.hasOwn(value,name)){if(spec.required)fail('Missing service input: '+name);continue}
  const item=value[name];let valid=false;
  if(spec.type==='string')valid=typeof item==='string'&&item.length<=(spec.maxLength??8192)&&(!spec.enum||spec.enum.includes(item));
  else if(spec.type==='integer')valid=Number.isSafeInteger(item);
  else if(spec.type==='number')valid=typeof item==='number'&&Number.isFinite(item);
  else if(spec.type==='boolean')valid=typeof item==='boolean';
  if(!valid)fail('Invalid service input: '+name);
  if(typeof item==='number'&&((spec.min!==undefined&&item<spec.min)||(spec.max!==undefined&&item>spec.max)))fail('Service input is outside its allowed range: '+name);
  result[name]=item;
 }
 return result;
}
const encode=(value,type)=>{if(type==='boolean'){if(typeof value!=='boolean')fail('Boolean column needs boolean input');return value?1:0}if(type==='text'){if(typeof value!=='string')fail('Text column needs string input');return value}if(typeof value!=='number'||!Number.isFinite(value)||type==='integer'&&!Number.isSafeInteger(value))fail('Numeric input does not match column type');return value};
const decode=(row,columns)=>Object.fromEntries(Object.entries(row).map(([name,value])=>[name,columns.find(col=>key(col.name)===key(name))?.type==='boolean'?Boolean(value):value]));
function queryFilters(filters,input,columns,values){
 const clauses=[];
 for(const filter of filters){
  if(!Object.hasOwn(input,filter.param))continue;
  const col=columns.find(item=>key(item.name)===key(filter.column)),value=encode(input[filter.param],col.type),columnName=sqlName(filter.column);
  if(filter.operator==='contains'){values.push('%'+String(value).replace(/[\\%_]/g,'\\$&')+'%');clauses.push(columnName+" LIKE ? ESCAPE '\\'")}
  else{const op={eq:'=',ne:'<>',lt:'<',lte:'<=',gt:'>',gte:'>='}[filter.operator];values.push(value);clauses.push(columnName+' '+op+' ?')}
 }
 return clauses.length?' WHERE '+clauses.join(' AND '):'';
}
function execute(db,manifest,serviceName,functionName,inputValue){
 const checked=manifest,svc=checked.services.find(item=>key(item.name)===key(serviceName));if(!svc)fail('Backend service not found');
 const fn=svc.functions.find(item=>key(item.name)===key(functionName));if(!fn)fail('Backend function not found');
 const input=validateInput(fn.input,inputValue),op=fn.operation,tableDef=checked.tables.find(item=>key(item.name)===key(op.table));
 const columns=tableDef.columns,byName=new Map(columns.map(col=>[key(col.name),col])),values=[];
 if(op.type==='insert'){
  const fields={};for(const [name,param] of Object.entries(op.values))if(Object.hasOwn(input,param))fields[name]=encode(input[param],byName.get(key(name)).type);
  const primary=columns.find(col=>col.primaryKey);if(primary.type==='text'&&!Object.hasOwn(fields,primary.name))fields[primary.name]=randomUUID();
  const names=Object.keys(fields);if(!names.length)fail('Insert has no supplied values');
  const result=db.prepare('INSERT INTO '+sqlName(op.table)+' ('+names.map(sqlName).join(',')+') VALUES ('+names.map(()=>'?').join(',')+')').run(...names.map(name=>fields[name]));
  return {changes:Number(result.changes),id:fields[primary.name]??Number(result.lastInsertRowid)};
 }
 if(op.type==='select'){
  const select=(op.columns||columns.map(col=>col.name)).map(sqlName).join(','),where=queryFilters(op.where,input,columns,values),orderBy=op.orderBy.length?' ORDER BY '+op.orderBy.map(item=>sqlName(item.column)+' '+item.direction.toUpperCase()).join(','):'';
  const limit=op.limitParam?(input[op.limitParam]??op.limit??100):(op.limit??100);
  const rows=db.prepare('SELECT '+select+' FROM '+sqlName(op.table)+where+orderBy+' LIMIT ?').all(...values,Math.max(1,Math.min(100,limit)));
  return rows.map(row=>decode(row,columns));
 }
 if(op.type==='update'){
  const fields={};for(const [name,param] of Object.entries(op.values))if(Object.hasOwn(input,param))fields[name]=encode(input[param],byName.get(key(name)).type);
  const names=Object.keys(fields);if(!names.length)fail('Update has no supplied values');
  const where=queryFilters(op.where,input,columns,values);if(!where)fail('Update conditions were not supplied');
  const primary=columns.find(col=>col.primaryKey).name,limit=Math.min(100,op.limit||100),target=sqlName(op.table);
  const result=db.prepare('UPDATE '+target+' SET '+names.map(name=>sqlName(name)+'=?').join(',')+' WHERE '+sqlName(primary)+' IN (SELECT '+sqlName(primary)+' FROM '+target+where+' ORDER BY '+sqlName(primary)+' LIMIT ?)').run(...names.map(name=>fields[name]),...values,limit);
  return {changes:Number(result.changes)};
 }
 if(op.type==='delete'){
  const where=queryFilters(op.where,input,columns,values);if(!where)fail('Delete conditions were not supplied');
  const primary=columns.find(col=>col.primaryKey).name,limit=Math.min(100,op.limit||100),target=sqlName(op.table);
  const result=db.prepare('DELETE FROM '+target+' WHERE '+sqlName(primary)+' IN (SELECT '+sqlName(primary)+' FROM '+target+where+' ORDER BY '+sqlName(primary)+' LIMIT ?)').run(...values,limit);
  return {changes:Number(result.changes)};
 }
 const selects=op.groupBy.map(sqlName);
 for(const item of op.aggregates){const fnSql=item.fn.toUpperCase();selects.push(fnSql+'('+sqlName(item.column)+') AS '+sqlName(item.as))}
 const where=queryFilters(op.where,input,columns,values),group=op.groupBy.length?' GROUP BY '+op.groupBy.map(sqlName).join(','):'';
 const rows=db.prepare('SELECT '+selects.join(',')+' FROM '+sqlName(op.table)+where+group+' LIMIT ?').all(...values,op.limit||100);
 return rows;
}

export function createWorkspaceBackendRuntime(databasePath=':memory:',maxOpenWorkspaces=4,sharedMemoryDatabase=null){
 const memory=databasePath===':memory:',root=memory?null:join(dirname(resolve(databasePath)),'workspaces'),connections=new Map(),boardPath=memory?null:resolve(databasePath);
 const connection=workspaceId=>{
  const id=String(workspaceId);if(!/^[A-Za-z0-9_-]{1,80}$/.test(id))fail('Invalid workspace identifier');
  if(memory&&sharedMemoryDatabase)return sharedMemoryDatabase;
  if(connections.has(id)){const db=connections.get(id);connections.delete(id);connections.set(id,db);return db}
  while(!memory&&connections.size>=maxOpenWorkspaces){const [oldest,db]=connections.entries().next().value;connections.delete(oldest);db.close()}
  let file=':memory:';
  if(!memory){mkdirSync(root,{recursive:true,mode:0o700});const digest=createHash('sha256').update(id).digest('hex').slice(0,32);file=join(root,digest+'.sqlite')}
  const db=new DatabaseSync(file);db.exec('PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=2500; PRAGMA max_page_count=16384');if(!memory)db.prepare('ATTACH DATABASE ? AS ib_board').run(boardPath);connections.set(id,db);return db;
 };
 const scoped=(manifest,owner)=>{
  const prefix='ib_'+createHash('sha256').update(String(owner)).digest('hex').slice(0,16)+'_';
  const names=new Map(manifest.tables.map(item=>[key(item.name),prefix+item.name]));
  return {...manifest,tables:manifest.tables.map(item=>({...item,name:names.get(key(item.name)),foreignKeys:item.foreignKeys.map(fk=>({...fk,table:names.get(key(fk.table))}))})),services:manifest.services.map(item=>({...item,functions:item.functions.map(fn=>({...fn,operation:{...fn.operation,table:names.get(key(fn.operation.table))}}))}))};
 };
 return {
  apply(workspaceId,owner,manifest){const normalized=normalizeBackend(manifest);return normalized?ensureSchema(connection(workspaceId),scoped(normalized,owner)):[]},
  prepare(workspaceId,entries){
   const db=connection(workspaceId),items=(entries||[]).map(entry=>({owner:entry.owner,manifest:normalizeBackend(entry.manifest)})).filter(entry=>entry.manifest);
   if(!items.length)return {changes:new Map(),commit(){},rollback(){}};
   db.exec('BEGIN IMMEDIATE');let settled=false;
   try{
    const changes=new Map(items.map(item=>[item.owner,ensureSchema(db,scoped(item.manifest,item.owner),{transaction:false})]));
    return {changes,commit(){if(settled)return;db.exec('COMMIT');settled=true},rollback(){if(settled)return;try{db.exec('ROLLBACK')}finally{settled=true}}};
   }catch(error){try{db.exec('ROLLBACK')}catch{}settled=true;throw error}
  },
  publish(workspaceId,entries,sourceDatabase,callback){
   const items=(entries||[]).map(entry=>({owner:entry.owner,manifest:normalizeBackend(entry.manifest)})).filter(entry=>entry.manifest);
   const db=items.length?connection(workspaceId):sourceDatabase,schema=items.length&&!memory?'ib_board':'main';
   if(items.length&&memory&&db!==sourceDatabase)fail('Atomic in-memory publication requires the workspace database connection');
   if(items.length&&!memory){const modes=[db.prepare('PRAGMA main.journal_mode').get().journal_mode,db.prepare('PRAGMA ib_board.journal_mode').get().journal_mode].map(value=>String(value).toLowerCase());if(modes.some(value=>['off','memory','wal'].includes(value)))throw Object.assign(new Error('Atomic backend publication requires SQLite rollback-journal mode for both databases.'),{status:503})}
   db.exec('BEGIN IMMEDIATE');
   try{
    const changes=new Map(items.map(item=>[item.owner,ensureSchema(db,items.length?scoped(item.manifest,item.owner):item.manifest,{transaction:false})]));
    const value=callback(db,schema,changes);db.exec('COMMIT');return value;
   }catch(error){try{db.exec('ROLLBACK')}catch{}throw error}
  },
  clone(workspaceId,sourceOwner,targetOwner,manifest){const normalized=normalizeBackend(manifest);if(!normalized)return[];const db=connection(workspaceId),source=scoped(normalized,sourceOwner),target=scoped(normalized,targetOwner),changes=ensureSchema(db,target);db.exec('BEGIN IMMEDIATE;PRAGMA defer_foreign_keys=ON');try{for(const [index,item] of normalized.tables.entries()){const from=source.tables[index],to=target.tables[index],columns=item.columns.map(column=>sqlName(column.name)).join(','),result=db.prepare('INSERT INTO '+sqlName(to.name)+' ('+columns+') SELECT '+columns+' FROM '+sqlName(from.name)).run();if(Number(result.changes))changes.push({table:item.name,change:'clone-rows',count:Number(result.changes)})}db.exec('COMMIT');return changes}catch(error){try{db.exec('ROLLBACK')}catch{}throw error}},
  call(workspaceId,owner,manifest,serviceName,functionName,input,{readOnly=false}={}){const normalized=normalizeBackend(manifest);if(!normalized)return null;const service=normalized.services.find(item=>key(item.name)===key(serviceName)),fn=service?.functions.find(item=>key(item.name)===key(functionName));if(readOnly&&fn&&!['select','aggregate'].includes(fn.operation.type))throw Object.assign(new Error('Candidate previews may only call read-only workspace services.'),{status:403});return execute(connection(workspaceId),scoped(normalized,owner),serviceName,functionName,input)},
  close(){for(const db of connections.values())if(db!==sharedMemoryDatabase)db.close();connections.clear()}
 };
}
