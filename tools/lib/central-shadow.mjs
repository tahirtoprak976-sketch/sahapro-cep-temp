// Read-only migration preparation. This module never writes to a phone or database.
import {createHash} from 'node:crypto';
import {ENTITY_STORES,APP_ID,SCHEMA_VERSION,stableStringify} from '../../js/core.js';
export const FORMAT='SAHAPRO_CENTRAL_SHADOW_V1';
export const CHUNK_BYTES=192*1024;
export const MAX_COPY_BYTES=128*1024*1024;
export const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export const canonical=value=>stableStringify(JSON.parse(JSON.stringify(value)));
// Explicit E literals remain safe even if the SQL connection changes its string settings.
export const sql=value=>"E'"+String(value).replaceAll('\\','\\\\').replaceAll("'","''")+"'";
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s);
const identity=s=>typeof s==='string'&&s.length>0&&s.length<=200&&!/[\x00-\x1f\x7f]/.test(s);
const date=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
const order=(a,b)=>Buffer.compare(Buffer.from(a.id),Buffer.from(b.id));
const need=(ok,message)=>{if(!ok)throw Error(message);};
function validText(value){
 if(typeof value==='string')return !/[\x00\ud800-\udfff]/u.test(value);
 if(Array.isArray(value))return value.every(validText);
 if(value&&typeof value==='object')return Object.entries(value).every(([k,v])=>validText(k)&&validText(v));
 return true;
}

export function joinBackupParts(parts){
 need(Array.isArray(parts)&&parts.length>0,'Tam yedek gerekli');
 const first=parts.find(x=>!x.part||x.part.no===1);
 need(first&&first.app===APP_ID&&first.schema_version===SCHEMA_VERSION&&date(first.exported_at),'Güncel SOLO tam yedeği gerekli');
 if(!first.part){need(parts.length===1,'Parçasız yedek tek dosya olmalı');return structuredClone(first);}
 const P=first.part;
 need(identity(P.set)&&Number.isInteger(P.of)&&P.of===parts.length&&Array.isArray(P.index),'Yedek setinin bütün parçaları gerekli');
 const numbers=new Set();
 for(const p of parts){
  need(p.part&&p.part.set===P.set&&p.part.of===P.of&&Number.isInteger(p.part.no)&&p.part.no>=1&&p.part.no<=P.of&&!numbers.has(p.part.no),'Tek ve aynı sete ait yedek parçaları gerekli');numbers.add(p.part.no);
  for(const k of ['app','app_version','schema_version','exported_at','device_install_id'])need(p[k]===first[k],'Parçaların kaynak cihazı veya zamanı farklı');
  need(p.part.no===1||Object.keys(p.data||{}).length===0,'Kayıtlar yalnız ilk yedek parçasında bulunmalı');
  need(Array.isArray(p.attachments)&&p.attachments.length===p.part.part_attachments,'Yedek dosya adedi uyuşmuyor');
  const want=P.index.filter(x=>x[3]===p.part.no);
  need(want.length===p.attachments.length&&want.every(x=>p.attachments.some(a=>a.id===x[0]&&a.record_type===x[1]&&a.record_id===x[2])),'Yedek dosya dizini eksik veya farklı');
  need(p.attachments.reduce((n,a)=>n+Buffer.from(a.base64||'','base64').length,0)===p.part.part_attachment_bytes,'Yedek parçasının dosya bayt toplamı farklı');
 }
 const indexIds=new Set();for(const x of P.index){need(Array.isArray(x)&&x.length===4&&x.slice(0,3).every(identity)&&!indexIds.has(x[0])&&Number.isInteger(x[3])&&x[3]>0&&x[3]<=P.of,'Yedek dosya dizini geçersiz');indexIds.add(x[0]);}
 const merged={...structuredClone(first),attachments:parts.slice().sort((a,b)=>a.part.no-b.part.no).flatMap(p=>structuredClone(p.attachments))};
 need(P.totals?.records===Object.values(first.data||{}).reduce((n,a)=>n+(Array.isArray(a)?a.length:0),0)&&P.totals?.attachments===merged.attachments.length,'Yedek seti toplamları uyuşmuyor');
 need(merged.attachments.reduce((n,a)=>n+Buffer.from(a.base64||'','base64').length,0)===P.totals?.attachment_bytes,'Yedek setinin dosya bayt toplamı farklı');
 delete merged.part;return merged;
}

export function prepareShadow(parts,{channel,sourceFiles=[]}={}){
 need(uuid(channel),'SOLO kanal kimliği gerekli');const backup=joinBackupParts(parts);
 need(backup.data&&typeof backup.data==='object'&&!Array.isArray(backup.data)&&Object.keys(backup.data).length===ENTITY_STORES.length&&ENTITY_STORES.every(s=>Array.isArray(backup.data[s])),'Tam yedekte50 kayıt deposunun tamamı bulunmalı');
 need(backup.coverage?.attachments_included===true&&Array.isArray(backup.attachments),'Dosyaları içeren Tam Yedek gerekli');
 need(backup.coverage?.consistent_snapshot===true,'Aynı veritabanı anından alınmış tam yedek gerekli');
 const records=[],stores=[];let recordBytes=0;
 for(const store of ENTITY_STORES){
  const rows=backup.data[store].slice().sort(order),ids=new Set();
  for(const r of rows){need(r&&typeof r==='object'&&!Array.isArray(r)&&identity(r.id)&&!ids.has(r.id),'Geçersiz veya tekrarlı kayıt kimliği: '+store);ids.add(r.id);need(validText(r),'Postgres metnine aktarılamayan kayıt');const text=canonical(r);recordBytes+=Buffer.byteLength(text);records.push({store,id:r.id,canonical_json:text,sha256:sha(text)});}
  stores.push({name:store,count:rows.length,active:rows.filter(r=>!r.deleted_at&&r.active!==false).length,sha256:sha('['+records.filter(r=>r.store===store).map(r=>r.canonical_json).join(',')+']')});
 }
 const files=[],fileContents=new Map(),fileIds=new Set();let fileBytes=0;
 for(const a of backup.attachments.slice().sort(order)){
  need(a&&identity(a.id)&&identity(a.record_type)&&identity(a.record_id)&&!fileIds.has(a.id),'Geçersiz veya tekrarlı dosya kimliği');fileIds.add(a.id);
  need(typeof a.base64==='string'&&/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(a.base64),'Yedek dosya içeriği eksik veya geçersiz');
  const bytes=Buffer.from(a.base64,'base64');need(bytes.toString('base64')===a.base64,'Dosya içeriği standart base64 olmalı');
  need(a.size===bytes.length&&validText(a),'Dosyanın kayıtlı boyutu veya metni farklı');
  const {base64,blob,...metadata}=a;fileBytes+=bytes.length;fileContents.set(a.id,bytes);files.push({id:a.id,metadata,bytes:bytes.length,sha256:sha(bytes),parts:Math.max(1,Math.ceil(bytes.length/CHUNK_BYTES))});
 }
 need(recordBytes+fileBytes<=MAX_COPY_BYTES,'Kopya128MiB sınırını aşıyor; dosya deposu kapasitesi ayrıca hazırlanmalı');
 const sources=sourceFiles.map(x=>({sha256:x.sha256,bytes:x.bytes})).sort((a,b)=>a.sha256.localeCompare(b.sha256));
 need(sources.length===parts.length&&sources.every(x=>/^[a-f0-9]{64}$/.test(x.sha256)&&Number.isSafeInteger(x.bytes)&&x.bytes>0),'Kaynak dosyaların özetleri gerekli');
 const sourceSetHash=sha(canonical(sources)),idHash=sha(channel+':'+sourceSetHash),id=[idHash.slice(0,8),idHash.slice(8,12),'5'+idHash.slice(13,16),'8'+idHash.slice(17,20),idHash.slice(20,32)].join('-');
 const manifest={format:FORMAT,id,channel,app_version:backup.app_version,schema_version:backup.schema_version,captured_at:backup.exported_at,source_device_id:backup.device_install_id||null,source_set_sha256:sourceSetHash,source_files:sources,stores,files,record_count:records.length,record_bytes:recordBytes,file_count:files.length,file_bytes:fileBytes,coverage:{records:true,attachments:true,meta:false,drafts:false,credentials:false,primary_ready:false},mode:'read_only_shadow'};
 const text=canonical(manifest),manifestHash=sha(text);
 return {manifest,manifestHash,records,fileContents,originalBackup:backup};
}

export function* importStatements(prepared){
 const {manifest:m,manifestHash,records,fileContents}=prepared;
 yield {name:'000-stage.sql',sql:`select solo_central.stage_snapshot(${sql(m.id)}::uuid,${sql(canonical(m))},${sql(manifestHash)});\n`};
 let number=1,batch=[],size=0;
 const nextName=()=>String(number++).padStart(5,'0');
 for(const r of records){const bytes=Buffer.byteLength(canonical(r));need(bytes<=600000,'Tek kayıt aktarım sınırını aşıyor');if(batch.length&&(size+bytes>300000||batch.length>=100)){yield {name:nextName()+'-records.sql',sql:`select solo_central.put_records(${sql(m.id)}::uuid,${sql(JSON.stringify(batch))}::jsonb);\n`};batch=[];size=0;}batch.push(r);size+=bytes;}
 if(batch.length)yield{name:nextName()+'-records.sql',sql:`select solo_central.put_records(${sql(m.id)}::uuid,${sql(JSON.stringify(batch))}::jsonb);\n`};
 for(const f of m.files){const data=fileContents.get(f.id);for(let part=0;part<f.parts;part++){const bytes=data.subarray(part*CHUNK_BYTES,(part+1)*CHUNK_BYTES);yield{name:nextName()+'-file.sql',sql:`select solo_central.put_file_chunk(${sql(m.id)}::uuid,${sql(f.id)},${part},${sql(bytes.toString('base64'))},${sql(sha(bytes))});\n`};}}
 yield{name:'99999-finalize.sql',sql:`select solo_central.finalize_snapshot(${sql(m.id)}::uuid);\n`};
}

export function verifyReadback(prepared,result){
 const {manifest:m}=prepared;need(result&&result.snapshot_id===m.id&&result.manifest_sha256===prepared.manifestHash&&result.status==='verified_readonly'&&result.primary_ready===false,'Sunucu kopyası doğrulanmış okuma kopyası olmalı');
 const stores=result.stores||[],files=result.files||[];
 need(stores.length===m.stores.length&&m.stores.every(x=>stores.some(y=>y.name===x.name&&y.count===x.count&&y.sha256===x.sha256)),'Sunucu kayıt sayıları veya içerik özetleri farklı');
 need(files.length===m.files.length&&m.files.every(x=>files.some(y=>y.id===x.id&&y.bytes===x.bytes&&y.sha256===x.sha256)),'Sunucu dosya sayıları, boyutları veya içerik özetleri farklı');
 return {verified:true,records:m.record_count,files:m.file_count,file_bytes:m.file_bytes,primary_ready:false,captured_at:m.captured_at};
}
