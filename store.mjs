import {DatabaseSync} from 'node:sqlite';
import {randomUUID,createHash} from 'node:crypto';
export function createStore(path=':memory:'){
 const db=new DatabaseSync(path);
 db.exec('PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS experiences(id TEXT PRIMARY KEY,title TEXT NOT NULL,active TEXT,updated INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS revisions(id TEXT PRIMARY KEY,experience TEXT NOT NULL REFERENCES experiences(id),parent TEXT,html TEXT NOT NULL,prompt TEXT NOT NULL,context TEXT NOT NULL,hash TEXT NOT NULL,created INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS states(experience TEXT PRIMARY KEY REFERENCES experiences(id),data TEXT NOT NULL);');
 const one=(sql,...p)=>db.prepare(sql).get(...p);
 const run=(sql,...p)=>db.prepare(sql).run(...p);
 const all=(sql,...p)=>db.prepare(sql).all(...p);
 const requireExperience=id=>{const e=one('SELECT * FROM experiences WHERE id=?',id);if(!e)throw Object.assign(new Error('Experience not found'),{status:404});return e};
 const tx=fn=>{db.exec('BEGIN');try{const value=fn();db.exec('COMMIT');return value}catch(e){db.exec('ROLLBACK');throw e}};
 function save({experience,title,html,prompt='',context={},expectedRevision}){
   return tx(()=>{const now=Date.now(),eid=experience||randomUUID(),rid=randomUUID();
   let prior=null;if(experience){prior=requireExperience(eid);if(expectedRevision!==prior.active)throw Object.assign(new Error('Revision changed; reload before publishing'),{status:409})}else run('INSERT INTO experiences VALUES(?,?,NULL,?)',eid,title,now);
   run('INSERT INTO revisions VALUES(?,?,?,?,?,?,?,?)',rid,eid,prior?.active??null,html,prompt,JSON.stringify(context),createHash('sha256').update(html).digest('hex'),now);
   run('UPDATE experiences SET active=?,title=?,updated=? WHERE id=?',rid,title,now,eid);return {id:eid,revision:rid}});
 }
 function read(id){const e=requireExperience(id);const r=one('SELECT * FROM revisions WHERE id=?',e.active);return {...e,html:r.html,prompt:r.prompt,context:JSON.parse(r.context),state:JSON.parse(one('SELECT data FROM states WHERE experience=?',id)?.data||'{}'),history:all('SELECT id,parent,hash,created,prompt FROM revisions WHERE experience=? ORDER BY created DESC,rowid DESC',id)}}
 function restore(id,revision){requireExperience(id);if(!one('SELECT id FROM revisions WHERE id=? AND experience=?',revision,id))throw Object.assign(new Error('Revision not found'),{status:404});run('UPDATE experiences SET active=?,updated=? WHERE id=?',revision,Date.now(),id);return read(id)}
 function state(id,data){requireExperience(id);const json=JSON.stringify(data);if(Buffer.byteLength(json)>65536)throw Object.assign(new Error('State too large'),{status:413});run('INSERT INTO states VALUES(?,?) ON CONFLICT(experience) DO UPDATE SET data=excluded.data',id,json);return data}
 function fork(id){const old=read(id);return tx(()=>{const eid=randomUUID(),rid=randomUUID(),now=Date.now();run('INSERT INTO experiences VALUES(?,?,?,?)',eid,old.title+' · branch',rid,now);run('INSERT INTO revisions VALUES(?,?,?,?,?,?,?,?)',rid,eid,old.active,old.html,old.prompt,JSON.stringify(old.context),createHash('sha256').update(old.html).digest('hex'),now);run('INSERT INTO states VALUES(?,?)',eid,JSON.stringify(old.state));return {id:eid,revision:rid}})}
 return {save,read,restore,state,fork,list:()=>all('SELECT * FROM experiences ORDER BY updated DESC'),close:()=>db.close()};
}
