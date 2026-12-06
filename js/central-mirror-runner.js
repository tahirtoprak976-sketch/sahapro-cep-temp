import{MIRROR_URL,prepareMirror,revisionVerdict,publishMirror}from'./central-mirror-core.js';
import{getLiveAccess}from'./secure-transfer-db.js';
import{remoteAuthority}from'./remote-approved-db.js';
import{isSessionUnlocked}from'./security.js';
import{startActivity,updateRisk}from'./update-safety.js';
import * as db from'./db.js';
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
   if(await db.metaGet('central_mirror_pending_v2'))return; // recovery journal owns the shared lock and pending intent
   const head=await call('status',{});if(!head.enabled)return;
   const plan=await prepareMirror(await db.readSnapshot({attachments:true,meta:true,drafts:false}));if(!await still())return;
   const local=await db.metaGet('central_mirror_cursor_v1');const verdict=revisionVerdict(head,local?.channel===config.channel?local:null,plan.hash);
   const receipt=verdict==='same'?await call('confirm',{revision:head.revision,sha256:plan.hash,captured_at:plan.captured_at}):await publishMirror(plan,head,call,{check:ready});
   if(verdict==='same'&&receipt.revision!==head.revision||receipt.source_sha256!==plan.hash||receipt.record_count!==plan.manifest.records.length||receipt.file_count!==plan.manifest.files.length)throw Error('Merkezi doğrulama makbuzu uyuşmuyor');
   if(!await still())return;
   await db.metaSet('central_mirror_cursor_v1',{channel:config.channel,revision:receipt.revision,source_sha256:receipt.source_sha256});
   await db.metaSet('central_mirror_status_v1',{state:'verified',at:new Date().toISOString(),captured_at:receipt.captured_at,revision:receipt.revision,records:receipt.record_count,files:receipt.file_count});
   window.dispatchEvent(new Event('sp-central-mirror'));return receipt;
  }catch(e){await db.metaSet('central_mirror_status_v1',{state:'waiting',at:new Date().toISOString(),message:String(e.message).slice(0,250)});window.dispatchEvent(new Event('sp-central-mirror'));throw e;}finally{release();}
 });}finally{running=false;}
}
export function startCentralMirror(){if(started)return;started=true;let timer;const tick=()=>checkCentralMirror().catch(()=>{});const changed=()=>{clearTimeout(timer);timer=setTimeout(tick,4000);};setInterval(tick,60000);window.addEventListener('online',changed);window.addEventListener('sp-records-committed',changed);document.addEventListener('visibilitychange',changed);setTimeout(tick,8000);}
