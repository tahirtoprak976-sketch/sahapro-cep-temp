// Candidate adapter: actual SOLO IndexedDB, crypto, lock and transport APIs.
// Not mounted by the live app. No new credentials or storage schema.
import * as db from '../../js/db.js';
import {getLiveAccess} from '../../js/secure-transfer-db.js';
import {remoteAuthority} from '../../js/remote-approved-db.js';
import {isSessionUnlocked,reauth} from '../../js/security.js';
import {startActivity,updateRisk} from '../../js/update-safety.js';
import {prepareMirror,publishMirror} from '../../js/central-mirror-core.js';
import {mirrorTransport} from '../../js/central-mirror-runner.js';
import {createRecoveryJournal} from './recovery-journal.mjs';
import {createRecoveryController} from './recovery-controller.mjs';
import {requestServerReview,requestReviewedGrant} from './recovery-owner-link.mjs';
import {mountRecoveryReview} from './recovery-review-ui.mjs';

const screen=()=>document.querySelector('#screen');
const ready=()=>localStorage.getItem('sp_driver')!=='1'&&document.visibilityState==='visible'&&navigator.onLine&&isSessionUnlocked()&&!document.querySelector('#lock-root')&&screen()?.dataset.viewReady==='1';
export async function mountPhoneRecovery(host){
 if(!host?.isConnected||!ready()||!navigator.locks)throw Error('RECOVERY_HELD');
 const initial=await getLiveAccess(),authority=await remoteAuthority(),device_id=await db.metaGet('device_install_id');
 if(!initial?.enabled||authority?.channel!==initial.channel||typeof device_id!=='string'||!device_id)throw Error('RECOVERY_HELD');
 const binding={channel:initial.channel,device_id};
 const current=async()=>{const config=await getLiveAccess(),a=await remoteAuthority(),device=await db.metaGet('device_install_id');return ready()&&config?.enabled&&config.channel===binding.channel&&config.token===initial.token&&a?.channel===binding.channel&&device===binding.device_id?binding:null;};
 const call=async(action,data)=>{if(!await current())throw Error('RECOVERY_HELD');return mirrorTransport(initial,action,data);};
 const capturePlan=async()=>prepareMirror(await db.readSnapshot({attachments:true,meta:true,drafts:false}));
 const journal=createRecoveryJournal({metaTxn:db.metaTxn,isReady:ready});
 const withLock=fn=>navigator.locks.request('sahapro-central-mirror',{ifAvailable:true},async lock=>{
  if(!lock||!await current()||updateRisk(screen()).busy)throw Error('RECOVERY_HELD');
  const release=startActivity('central-mirror-recovery');try{return await fn();}finally{release();}
 });
 const baseController=createRecoveryController({journal,withLock,current,call,capture:capturePlan,publish:publishMirror,reviewOwner:args=>requestReviewedGrant({...args,call}),reauth:()=>reauth('Merkezi kopyanın güvenli kurtarılması')});
 const controller=Object.fromEntries(['start','checkPending','cancelPending'].map(k=>[k,async(...args)=>{const result=await baseController[k](...args);window.dispatchEvent(new Event('sp-central-mirror'));return result;}]));
 const view=await withLock(async()=>{
  const local=await journal.read();
  if(local.pending)return {pending:local.pending,review:null};
  const plan=await capturePlan(),review=await requestServerReview({call,plan,cursor:local.cursor});return {pending:false,review};
 });
 if(!host.isConnected||!await current())throw Error('RECOVERY_HELD');
 const ui=mountRecoveryReview(host,{binding,review:view.review,controller,pending:!!view.pending?.recovery});
 if(view.pending){const message=host.ownerDocument.createElement('p');message.textContent='Önceki aktarımın makbuzunu kontrol edin. Yeni aktarım başlatılmadı.';ui.prepend(message);}
 return ui;
}
