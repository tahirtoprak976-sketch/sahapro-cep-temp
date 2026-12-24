// Offline reconciliation only. Never writes a cursor, sends a request, or authorizes recovery.
import {createHash} from 'node:crypto';
const sha=s=>createHash('sha256').update(s).digest('hex');
const stable=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(stable).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
function index(rows,key){
 if(!Array.isArray(rows))throw Error('INVALID_INDEX');
 const map=new Map();for(const row of rows){const k=key(row);if(map.has(k)||!hex(row.sha256))throw Error('INVALID_INDEX');map.set(k,row);}return map;
}
function manifest(m){
 if(m?.format!=='SAHAPRO_LIVE_MIRROR_V1'||typeof m.device_id!=='string'||!m.device_id||!Array.isArray(m.stores)||m.stores.length!==51||new Set(m.stores).size!==51||!Array.isArray(m.records)||!Array.isArray(m.files)||m.records.length>10000||m.files.length>500)throw Error('INVALID_MANIFEST');
 const r=index(m.records,x=>{if(!m.stores.includes(x.store)||typeof x.id!=='string'||!x.id)throw Error('INVALID_RECORD');return JSON.stringify([x.store,x.id]);});
 const f=index(m.files,x=>{if(typeof x.id!=='string'||!x.id||typeof x.metadata!=='string'||!Number.isSafeInteger(x.bytes)||x.bytes<0)throw Error('INVALID_FILE');return x.id;});
 if(m.files.reduce((n,x)=>n+x.bytes,0)>134217728||Buffer.byteLength(stable(m))>800000)throw Error('CAPACITY');
 return {r,f,hash:sha(stable(m))};
}
export function analyzeRecovery({phone,central,head,cursor,historicalReceipt}){
 const p=manifest(phone),c=manifest(central);
 if(!head?.enabled||head.primary_ready!==false||!Number.isSafeInteger(head.revision)||!Number.isSafeInteger(cursor?.revision)||cursor.revision<0||cursor.revision>=head.revision||!hex(cursor.source_sha256)||typeof cursor.channel!=='string'||cursor.channel!==head.channel||historicalReceipt?.channel!==head.channel||historicalReceipt.revision!==cursor.revision||historicalReceipt.source_sha256!==cursor.source_sha256||phone.device_id!==central.device_id||head.device_id!==phone.device_id||stable(phone.stores)!==stable(central.stores)||head.source_sha256!==c.hash||head.record_count!==c.r.size||head.file_count!==c.f.size)throw Error('UNVERIFIED_LINEAGE');
 function compare(before,after,kind){const missing=[],changed=[],added=[];for(const [k,v]of before){const n=after.get(k);if(!n)missing.push(k);else if(stable(v)!==stable(n))changed.push({key:k,before:v.sha256,after:n.sha256,...(kind==='file'?{before_metadata:sha(v.metadata),after_metadata:sha(n.metadata)}:{})});}for(const k of after.keys())if(!before.has(k))added.push(k);return{missing,changed,added};}
 const records=compare(c.r,p.r,'record'),files=compare(c.f,p.f,'file');
 const blocked=records.missing.length>0||files.missing.length>0;
 const diff_hash=sha(stable({records,files}));
 return {diff_hash,status:blocked?'BLOCKED_SOURCE_REMOVAL':'OWNER_REVIEW_REQUIRED',primary_ready:false,can_write:false,from_revision:cursor.revision,base_revision:head.revision,base_sha256:c.hash,phone_sha256:p.hash,records,files};
}
