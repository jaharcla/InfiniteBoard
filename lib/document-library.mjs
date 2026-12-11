import {createHash,randomUUID} from 'node:crypto';

const MAX_DOCUMENT_BYTES=4*1024*1024;
const MAX_WORKSPACE_BYTES=50*1024*1024;
const STOP=new Set('a an and are as at be by for from how i in is it of on or the this to was what when where which who why with'.split(' '));

function chunks(text,size=1800,overlap=180){
 const result=[];for(let start=0;start<text.length;start+=size-overlap){const value=text.slice(start,start+size).trim();if(value)result.push(value)}return result;
}

export function createWorkspaceDocumentLibrary(db,requireWorkspace){
 const one=(sql,...values)=>db.prepare(sql).get(...values),all=(sql,...values)=>db.prepare(sql).all(...values),run=(sql,...values)=>db.prepare(sql).run(...values);
 db.exec('CREATE TABLE IF NOT EXISTS workspace_documents(id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,name TEXT NOT NULL,media_type TEXT NOT NULL,sha256 TEXT NOT NULL,source_bytes INTEGER NOT NULL,created INTEGER NOT NULL,UNIQUE(workspace_id,sha256));CREATE TABLE IF NOT EXISTS workspace_document_chunks(id INTEGER PRIMARY KEY,document_id TEXT NOT NULL REFERENCES workspace_documents(id) ON DELETE CASCADE,workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,page INTEGER,section TEXT,chunk_index INTEGER NOT NULL,text TEXT NOT NULL);CREATE INDEX IF NOT EXISTS workspace_document_chunks_workspace_idx ON workspace_document_chunks(workspace_id,document_id);CREATE VIRTUAL TABLE IF NOT EXISTS workspace_document_search USING fts5(document_id UNINDEXED,workspace_id UNINDEXED,name,content,tokenize="unicode61 remove_diacritics 2");');
 if(!all('PRAGMA table_info(workspace_document_chunks)').some(column=>column.name==='section'))db.exec('ALTER TABLE workspace_document_chunks ADD COLUMN section TEXT');
 const transaction=operation=>{db.exec('BEGIN IMMEDIATE');try{const result=operation();db.exec('COMMIT');return result}catch(error){db.exec('ROLLBACK');throw error}};
 const list=workspaceId=>{requireWorkspace(workspaceId);return all('SELECT d.id,d.name,d.media_type AS mediaType,d.source_bytes AS sourceBytes,d.created,COUNT(c.id) AS chunks FROM workspace_documents d LEFT JOIN workspace_document_chunks c ON c.document_id=d.id WHERE d.workspace_id=? GROUP BY d.id ORDER BY d.created DESC',workspaceId)};
 const add=(workspaceId,{name,mediaType='text/plain',text,pages=[],sourceBytes}={})=>{
  requireWorkspace(workspaceId);name=String(name||'').trim().slice(0,180);text=String(text||'');const bytes=Number.isSafeInteger(sourceBytes)&&sourceBytes>=0?sourceBytes:Buffer.byteLength(text,'utf8');
  if(!name||!text.trim())throw Object.assign(new Error('Document name and extracted text are required.'),{status:400});
  if(bytes>MAX_DOCUMENT_BYTES||Buffer.byteLength(text,'utf8')>MAX_DOCUMENT_BYTES)throw Object.assign(new Error('Each document must be at most 4 MB.'),{status:413});
  const sha256=createHash('sha256').update(text).digest('hex'),existing=one('SELECT id,name FROM workspace_documents WHERE workspace_id=? AND sha256=?',workspaceId,sha256);
  if(existing)return {...existing,deduplicated:true};
  const usage=one('SELECT COALESCE(SUM(source_bytes),0) AS bytes,COUNT(*) AS count FROM workspace_documents WHERE workspace_id=?',workspaceId);
  if(usage.count>=500||usage.bytes+bytes>MAX_WORKSPACE_BYTES)throw Object.assign(new Error('Workspace source storage limit reached.'),{status:413});
  const entries=[];let index=0;const blocks=Array.isArray(pages)&&pages.length?pages.map((item,i)=>({page:Number.isInteger(item.page)?item.page:null,section:typeof item.section==='string'?item.section.slice(0,300):null,text:String(item.text||'')})):[{page:null,section:null,text}];
  for(const block of blocks)for(const value of chunks(block.text))entries.push({page:block.page,section:block.section,index:index++,text:value});
  if(!entries.length)throw Object.assign(new Error('No searchable text was extracted.'),{status:400});
  const id=randomUUID(),created=Date.now();
  transaction(()=>{run('INSERT INTO workspace_documents(id,workspace_id,name,media_type,sha256,source_bytes,created) VALUES(?,?,?,?,?,?,?)',id,workspaceId,name,String(mediaType||'text/plain').slice(0,120),sha256,bytes,created);for(const entry of entries){const inserted=run('INSERT INTO workspace_document_chunks(document_id,workspace_id,page,section,chunk_index,text) VALUES(?,?,?,?,?,?)',id,workspaceId,entry.page,entry.section,entry.index,entry.text),chunkId=Number(inserted.lastInsertRowid);run('INSERT INTO workspace_document_search(rowid,document_id,workspace_id,name,content) VALUES(?,?,?,?,?)',chunkId,id,workspaceId,name,(entry.section?entry.section+'\n':'')+entry.text)}});
  return {id,name,mediaType,sourceBytes:bytes,created,chunks:entries.length,deduplicated:false};
 };
 const remove=(workspaceId,id)=>{requireWorkspace(workspaceId);const document=one('SELECT id FROM workspace_documents WHERE id=? AND workspace_id=?',id,workspaceId);if(!document)return {deleted:false};transaction(()=>{const rows=all('SELECT id FROM workspace_document_chunks WHERE document_id=? AND workspace_id=?',id,workspaceId);for(const row of rows)run('DELETE FROM workspace_document_search WHERE rowid=?',row.id);run('DELETE FROM workspace_documents WHERE id=? AND workspace_id=?',id,workspaceId)});return {deleted:true}};
 const search=(workspaceId,query,limit=6)=>{
  requireWorkspace(workspaceId);const terms=[...new Set((String(query||'').toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'-]{1,}/gu)||[]).filter(term=>!STOP.has(term)))].slice(0,12);if(!terms.length)return[];
  const match=terms.map(term=>'"'+term.replaceAll('"','""')+'"*').join(' OR '),count=Math.max(1,Math.min(8,Number(limit)||6));
  return all('SELECT d.name,d.media_type AS mediaType,c.page,c.section,c.text FROM workspace_document_search f JOIN workspace_document_chunks c ON c.id=f.rowid JOIN workspace_documents d ON d.id=c.document_id WHERE f.workspace_id=? AND workspace_document_search MATCH ? ORDER BY bm25(workspace_document_search,0,0,1.0,1.0),d.created DESC LIMIT ?',workspaceId,match,count).map(item=>({text:item.text,source:item.name+(item.section?' · '+item.section:'')+(item.page?' · p. '+item.page:''),capability:'Workspace sources',untrusted:true,mediaType:item.mediaType}));
 };
 return {list,add,remove,search};
}
