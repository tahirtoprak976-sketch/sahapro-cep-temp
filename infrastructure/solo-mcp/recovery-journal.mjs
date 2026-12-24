// Candidate adapter for the real db.metaTxn API. Only four synchronization metadata
// keys and read-only device/consent checks; never writes a business store.
import {verifyPendingReceipt,verifyRecoveryReceipt} from './recovery-client.mjs';
export const KEYS=Object.freeze({cursor:'central_mirror_cursor_v1',pending:'central_mirror_pending_v2',status:'central_mirror_status_v1',device:'device_install_id',consent:'remote_approved_authority'});
const keys=Object.values(KEYS);
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const rev=n=>Number.isSafeInteger(n)&&n>=0;
const str=s=>typeof s==='string'&&s.length>0&&s.length<=200;
const eq=(a,b)=>a?.channel===b?.channel&&a?.revision===b?.revision&&a?.source_sha256===b?.source_sha256;
const stable=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(stable).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';
function guardPending(p){
 const allowed=['channel','device_id','base_revision','base_hash','source_hash','record_count','file_count','run_id','captured_at','recovery','base_cursor_missing'];
 if(!p||Object.keys(p).some(k=>!allowed.includes(k))||![p.channel,p.device_id,p.run_id].every(str)||!rev(p.base_revision)||!hex(p.base_hash)||!hex(p.source_hash)||!rev(p.record_count)||p.record_count>10000||!rev(p.file_count)||p.file_count>500||typeof p.captured_at!=='string'||!Number.isFinite(Date.parse(p.captured_at)))throw Error('JOURNAL_INVALID');
 if(Object.hasOwn(p,'base_cursor_missing')&&(p.base_cursor_missing!==true||p.base_revision!==0||p.recovery))throw Error('JOURNAL_INVALID');
 if(p.recovery){const g=p.recovery;if(Object.keys(g).sort().join(',')!=='cursor_hash,cursor_revision,grant_id,reviewed_diff_hash'||!str(g.grant_id)||!rev(g.cursor_revision)||g.cursor_revision>=p.base_revision||!hex(g.cursor_hash)||!hex(g.reviewed_diff_hash))throw Error('JOURNAL_INVALID');}
 return structuredClone(p);
}
export function createRecoveryJournal({metaTxn,isReady}){
 if(typeof metaTxn!=='function'||typeof isReady!=='function')throw Error('JOURNAL_CONFIG');
 const guard=(v,p)=>{if(isReady()!==true||v[KEYS.device]!==p.device_id||v[KEYS.consent]?.enabled!==true||v[KEYS.consent]?.channel!==p.channel)throw Error('JOURNAL_HELD');};
 const expected=p=>p.base_cursor_missing===true?null:({channel:p.channel,revision:p.recovery?.cursor_revision??p.base_revision,source_sha256:p.recovery?.cursor_hash??p.base_hash});
 return {
  async read(){return metaTxn(keys,v=>({result:{cursor:v[KEYS.cursor],pending:v[KEYS.pending],status:v[KEYS.status]}}));},
  async stage(value){
   const p=guardPending(value);
   return metaTxn(keys,v=>{guard(v,p);if(!eq(v[KEYS.cursor],expected(p)))throw Error('JOURNAL_CURSOR_CONFLICT');
    const old=v[KEYS.pending];if(old!==null&&old!==undefined&&stable(old)!==stable(p))throw Error('JOURNAL_PENDING_CONFLICT');
    return {set:{[KEYS.pending]:p,[KEYS.status]:{state:'waiting',phase:'receipt',at:new Date().toISOString(),message:'Aktarım makbuzu bekleniyor. Telefon kayıtları korunuyor.'}},result:p};
   });
  },
  async cancel({pending,proof}){
   const p=guardPending(pending);
   return metaTxn(keys,v=>{guard(v,p);if(stable(v[KEYS.pending])!==stable(p)||!eq(v[KEYS.cursor],expected(p)))throw Error('JOURNAL_CURSOR_CONFLICT');
    if(!p.recovery||proof?.state!=='cancelled'||proof.run_id!==p.run_id||proof.grant_id!==p.recovery.grant_id||proof.source_hash!==p.source_hash||proof.head_revision!==p.base_revision||proof.head_hash!==p.base_hash)throw Error('JOURNAL_CANCEL_UNVERIFIED');
    const status={state:'waiting',phase:'review',at:new Date().toISOString(),message:'Tamamlanmamış aktarım iptal edildi. Yeni karşılaştırma gerekli.'};
    return {set:{[KEYS.pending]:null,[KEYS.status]:status},result:{state:'cancelled',status}};
   });
  },
  async finalize({pending,receipt}){
   const p=guardPending(pending);
   return metaTxn(keys,v=>{guard(v,p);if(stable(v[KEYS.pending])!==stable(p)||!eq(v[KEYS.cursor],expected(p)))throw Error('JOURNAL_CURSOR_CONFLICT');
    const args={pending:p,receipt,channel:p.channel,device_id:p.device_id,cursor:v[KEYS.cursor]};
    const cursor=p.recovery?verifyRecoveryReceipt(args):verifyPendingReceipt({...args,head:receipt?.head});
    // The cursor, pending marker and status commit in ONE IndexedDB transaction.
    // No status claiming success is written before the authenticated receipt verifies.
    const status={state:'verified',at:new Date().toISOString(),revision:cursor.revision,captured_at:p.captured_at,records:receipt.record_count,files:receipt.file_count};
    return {set:{[KEYS.cursor]:cursor,[KEYS.pending]:null,[KEYS.status]:status},result:{cursor,status}};
   });
  }
 };
}
