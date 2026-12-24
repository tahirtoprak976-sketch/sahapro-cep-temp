// Candidate phone flow. Bind the production session/pairing guard and the SAME
// Web Lock used by the normal mirror runner before release. Never creates grants.
import {makeRecoveryPending} from './recovery-client.mjs';
const same=(a,b)=>a?.revision===b?.revision&&a?.source_sha256===b?.source_sha256;
export function createRecoveryController({journal,withLock,current,call,capture,publish,reviewOwner,reauth,now=()=>Date.now(),newId=()=>crypto.randomUUID()}){
 for(const f of [withLock,current,call,capture,publish,reviewOwner,reauth,now,newId])if(typeof f!=='function')throw Error('RECOVERY_CONFIG');
 if(!journal?.read||!journal.stage||!journal.finalize||!journal.cancel)throw Error('RECOVERY_CONFIG');
 async function session(binding){const s=await current();if(!s||s.channel!==binding.channel||s.device_id!==binding.device_id)throw Error('RECOVERY_HELD');return s;}
 const send=async(binding,a,d)=>{await session(binding);return call(a,d);};
 async function recoverReceipt(binding,pending){
  const receipt=await send(binding,'receipt',{run_id:pending.run_id});
  await session(binding);return journal.finalize({pending,receipt});
 }
 return {
  // Only from the owner's explicit click. No automatic approval or background writes.
  async start(binding,review){
   return withLock(async()=>{
    await session(binding);
    let local=await journal.read();if(local.pending)throw Error('RECOVERY_PENDING_EXISTS');
    const head=await send(binding,'status',{}),plan=await capture();
    if(!head?.enabled||!local.cursor||review?.status!=='OWNER_REVIEW_REQUIRED'||review.can_write!==false||review.phone_sha256!==plan.hash||review.base_revision!==head.revision||review.base_sha256!==head.source_sha256||review.from_revision!==local.cursor.revision||review.records?.missing?.length!==0||review.files?.missing?.length!==0)throw Error('RECOVERY_REVIEW_REQUIRED');
    // reviewOwner must be an authenticated owner-controlled workflow showing exact diffs;
    // it returns the externally issued grant only after explicit approval and reauth.
    if(await reauth()!==true)throw Error('RECOVERY_HELD');
    const grant=await reviewOwner({review,head,cursor:local.cursor,plan,binding});
    await session(binding);
    const freshHead=await send(binding,'status',{}),freshPlan=await capture(),freshLocal=await journal.read();
    if(freshLocal.pending||!same(freshHead,head)||!same(freshLocal.cursor,local.cursor)||freshLocal.cursor?.channel!==local.cursor.channel||freshPlan.hash!==plan.hash)throw Error('RECOVERY_REVIEW_CHANGED');
    const run_id=newId(),x=makeRecoveryPending({grant,review,plan:freshPlan,head:freshHead,cursor:freshLocal.cursor,...binding,run_id,now:now()});
    const pending={...x.pending,captured_at:freshPlan.captured_at};
    await session(binding);await journal.stage(pending); // durable BEFORE first network write
    let started=false;
    await publish(freshPlan,freshHead,async(a,d)=>{
     if(a==='begin'){if(started||d.id!==run_id||d.sha256!==pending.source_hash||d.base_revision!==pending.base_revision||d.manifest!==freshPlan.text||d.captured_at!==pending.captured_at)throw Error('RECOVERY_BINDING');started=true;return send(binding,'recovery_begin',x.request);}
     if(!started||!['records','file','finish'].includes(a)||d.id!==run_id)throw Error('RECOVERY_BINDING');
     return send(binding,a,d);
    },{id:run_id});
    // The ordinary finish response is not enough: prove the exact committed run.
    return recoverReceipt(binding,pending);
   });
  },
  // Explicit owner action only. No local pending marker is cleared without
  // an authenticated cancellation proof; a committed run cannot be cancelled.
  async cancelPending(binding){
   return withLock(async()=>{await session(binding);const {pending}=await journal.read();if(!pending?.recovery||pending.channel!==binding.channel||pending.device_id!==binding.device_id)throw Error('RECOVERY_HELD');
    if(await reauth()!==true)throw Error('RECOVERY_HELD');
    const proof=await send(binding,'recovery_cancel',{run_id:pending.run_id,grant_id:pending.recovery.grant_id,source_hash:pending.source_hash});
    await session(binding);return journal.cancel({pending,proof});
   });
  },
  // Safe after app restart or lost finish response; NEVER starts a new run.
  async checkPending(binding){
   return withLock(async()=>{await session(binding);const {pending}=await journal.read();if(!pending)return {state:'none'};
    if(pending.channel!==binding.channel||pending.device_id!==binding.device_id)throw Error('RECOVERY_HELD');
    return recoverReceipt(binding,pending);
   });
  }
 };
}
