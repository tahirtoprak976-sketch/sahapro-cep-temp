import assert from'node:assert/strict';
import{mkdtemp,writeFile,readFile,readdir,rm}from'node:fs/promises';
import{tmpdir}from'node:os';import{join,resolve}from'node:path';import{execFileSync,spawnSync}from'node:child_process';import{randomUUID}from'node:crypto';
import{buildBackup}from'../js/core.js';import{encodeBackup}from'../js/backup-crypt.js';
const dir=await mkdtemp(join(tmpdir(),'TEST-central151-')),repo=resolve(new URL('..',import.meta.url).pathname),unsafe=join(repo,'..TEST-private151-'+randomUUID()),script=join(repo,'tools/central-shadow-operator.mjs');
try{
 const b={...buildBackup({customers:[{id:'TEST-cli151',name:'TEST original cli151'}]},'TEST-device151','2026-01-03T00:00:00.000Z'),attachments:[],coverage:{consistent_snapshot:true,attachments_included:true},meta:[{key:'TEST-private-only',value:'TEST omitted setting'}]};
 const file=join(dir,'TEST-source151.sahapro'),passwordFile=join(dir,'TEST-password151.txt'),out=join(dir,'private'),password='TEST-password151';await writeFile(passwordFile,password+'\n',{mode:0o600});await writeFile(file,await encodeBackup(b,password));
 const args=['--backup',file,'--channel',randomUUID(),'--password-file',passwordFile];
 const result=JSON.parse(execFileSync(process.execPath,[script,...args,'--out-dir',out],{encoding:'utf8'}));assert.equal(result.records,1);assert.equal(result.status,'prepared_not_imported');assert.equal(result.primary_ready,false);
 const files=await readdir(out);assert(files.some(f=>f.endsWith('-records.sql')));assert(files.includes('99999-finalize.sql'));assert(!JSON.stringify(result).includes(password));
 for(const f of files){const text=await readFile(join(out,f),'utf8');assert(!text.includes(password));assert(!text.includes('TEST-private-only'));}
 assert.notEqual(spawnSync(process.execPath,[script,...args,'--out-dir',out],{encoding:'utf8'}).status,0,'existing private artifacts are never overwritten');
 const denied=spawnSync(process.execPath,[script,...args,'--out-dir',unsafe],{encoding:'utf8'});assert.notEqual(denied.status,0);assert.match(denied.stderr,/repo içine/);assert.equal((await readdir(unsafe)).length,0);
 console.log('central CLI151 PASS: actual encrypted native file; private bounded SQL artifacts; password/settings excluded; overwrite and repository-output refusal');
}finally{await rm(dir,{recursive:true,force:true});await rm(unsafe,{recursive:true,force:true});}
