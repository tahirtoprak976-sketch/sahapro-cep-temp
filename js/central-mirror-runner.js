import{MIRROR_URL,prepareMirror,revisionVerdict,publishMirror}from'./central-mirror-core.js';
import{getLiveAccess}from'./secure-transfer-db.js';
import{remoteAuthority}from'./remote-approved-db.js';
import{isSessionUnlocked}from'./security.js';
import{startActivity,updateRisk}from'./update-safety.js';
import * as db from'./db.js';
import{makePending}from'../infrastructure/solo-mcp/recovery-client.mjs';
import{createRecoveryJournal,KEYS}from'../infrastructure/solo-mcp/recovery-journal.mjs';
let running=false,started=false;
const ready=()=>localStorage.getItem('sp_driver')!=='1'&&document.visibilityState==='visible'&&navigator.onLine&&isSessionUnlocked()&&!document.querySelector('#lock-root')&&document.querySelector('#screen')?.dataset.viewReady==='1';
export async function mirrorTransport(config,action,data={}){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
 try{const r=await fetch(MIRROR_URL,{method:'POST',headers:{Authorization:'Bearer '+config.token,'Content-Type':'application/json'},body:JSON.stringify({channel:config.channel,action,data}),signal:controller.signal,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});const x=await r.json();if(!r.ok||!x.ok)throw Error(r.status===401?'Merkezi bağlantı kapalı veya süresi dolmuş':x.error==='OP_CONFLICT'?'Eşitleme sürümü değişti; kayıtlar korunuyor.':x.error==='RECOVERY_ALREADY_COMMITTED'?'Aktarım tamamlanmış; makbuzu kontrol edin.':x.error==='RECOVERY_CONFLICT'?'Kurtarma karşılaştırması değişti; kayıtlar korunuyor.':'Merkezi kopya güncellenemedi; kayıtlar telefonda korunuyor.');return x.result;}finally{clearTimeout(timer);}
}
export async function checkCentralMirror(){
 if(running||!ready()||!navigator.locks||updateRisk(document.querySelector('#screen')).busy)return;
 running=true;
 try{return await navigator.locks.request('sahapro-central-mirror',{ifAvailable:true},async lock=>{
  if(!lock)return;const config=await getLiveAccess(),authority=await remoteAuthority();if(!config?.enabled||authority?.channel!==config.channel||!ready())return;
  const still=async()=>{const c=await getLiveAccess();return ready()&&c?.enabled&&c.channel===config.channel&&c.token===config.token&&(await remoteAuthority())?.channel===config.channel;};
  const call=async(action,data)=>{if(!await still())throw Error('Eşitleme duraklatıldı');return mirrorTransport(config,action,data);};
  const release=startActivity('central-mirror');
  try{
   const journal=createRecoveryJournal({metaTxn:db.metaTxn,isReady:ready});
   const state=await journal.read(),pending=state.pending;
   // Recovery runs require explicit owner action. Ordinary runs may resume only
   // their already-uploaded finish, never publish a different pending source.
   if(pending?.recovery)return;
   const device_id=await db.metaGet('device_install_id');
   const head=await call('status',{});if(!head.enabled)return;
   const finishProof=async p=>{
    if(!await still()||p.channel!==config.channel||p.device_id!==device_id)throw Error('Bekleyen aktarım bu cihaza ait değil');
    const proof=await call('receipt',{run_id:p.run_id});
    if(!await still())return;
    const result=await journal.finalize({pending:p,receipt:proof});
    window.dispatchEvent(new Event('sp-central-mirror'));return result.status;
   };
   if(pending){
    if(pending.channel!==config.channel||pending.device_id!==device_id)throw Error('Bekleyen aktarım bu cihaza ait değil');
    await journal.stage(pending); // checks the exact old cursor, device and consent
    if(head.revision===pending.base_revision&&head.source_sha256===pending.base_hash){
     // Pending is persisted only after every upload acknowledgement, immediately
     // before finish. Retrying the same finish ID is safe; no begin is sent.
     await call('finish',{id:pending.run_id});
    }else if(head.revision!==pending.base_revision+1||head.source_sha256!==pending.source_hash){
     throw Error('Bekleyen aktarımın merkezi sürümü değişti; kayıtlar korunuyor.');
    }
    return finishProof(pending);
   }
   const plan=await prepareMirror(await db.readSnapshot({attachments:true,meta:true,drafts:false}));if(!await still())return;
   const local=state.cursor,verdict=revisionVerdict(head,local?.channel===config.channel?local:null,plan.hash);
   if(verdict==='same'){
    const receipt=await call('confirm',{revision:head.revision,sha256:plan.hash,captured_at:plan.captured_at});
    if(receipt.revision!==head.revision||receipt.source_sha256!==plan.hash||receipt.record_count!==plan.manifest.records.length||receipt.file_count!==plan.manifest.files.length)throw Error('Merkezi doğrulama makbuzu uyuşmuyor');
    if(!await still())return;
    await db.metaTxn([KEYS.cursor,KEYS.pending,KEYS.device,KEYS.consent,KEYS.status],v=>{
     if(!ready()||v[KEYS.pending]||v[KEYS.device]!==device_id||v[KEYS.consent]?.enabled!==true||v[KEYS.consent]?.channel!==config.channel||JSON.stringify(v[KEYS.cursor])!==JSON.stringify(local))throw Error('Merkezi doğrulama değişti');
     return {set:{[KEYS.cursor]:{channel:config.channel,revision:receipt.revision,source_sha256:receipt.source_sha256},[KEYS.status]:{state:'verified',at:new Date().toISOString(),captured_at:receipt.captured_at,revision:receipt.revision,records:receipt.record_count,files:receipt.file_count}}};
    });
    window.dispatchEvent(new Event('sp-central-mirror'));return receipt;
   }
   const genesis=local==null&&head.revision===0;
   if(!genesis&&(local?.channel!==config.channel||local.revision!==head.revision||local.source_sha256!==head.source_sha256))throw Error('Cihaz ile merkez sürümü farklı. Kayıtlar korunuyor; bağlantıyı incelemek gerekiyor.');
   const run_id=crypto.randomUUID(),intent={...makePending({channel:config.channel,device_id,head,plan,run_id}),captured_at:plan.captured_at,...(genesis?{base_cursor_missing:true}:{})};
   await publishMirror(plan,head,async(action,data)=>{
    if(action==='finish'){
     if(data.id!==run_id||!await still())throw Error('Eşitleme duraklatıldı');
     await journal.stage(intent); // durable before any finish can be sent
    }
    return call(action,data);
   },{id:run_id,check:ready});
   return finishProof(intent);
  }catch(e){await db.metaSet('central_mirror_status_v1',{state:'waiting',at:new Date().toISOString(),message:String(e.message).slice(0,250)});window.dispatchEvent(new Event('sp-central-mirror'));throw e;}finally{release();}
 });}finally{running=false;}
}
export function startCentralMirror(){if(started)return;started=true;let timer;const tick=()=>checkCentralMirror().catch(()=>{});const changed=()=>{clearTimeout(timer);timer=setTimeout(tick,4000);};setInterval(tick,60000);window.addEventListener('online',changed);window.addEventListener('sp-records-committed',changed);document.addEventListener('visibilitychange',changed);setTimeout(tick,8000);}
