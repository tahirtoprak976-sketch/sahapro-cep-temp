// Transport-neutral client candidate. No database or phone globals; no deployment.
// Persist pending intent BEFORE calling begin; never advance a cursor without proof.
const hex=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
const rev=n=>Number.isSafeInteger(n)&&n>=0;
export function makePending({channel,device_id,head,plan,run_id}){
 if(typeof channel!=='string'||!channel||typeof device_id!=='string'||!device_id||typeof run_id!=='string'||!run_id||!head?.enabled||!rev(head.revision)||!hex(head.source_sha256)||!hex(plan?.hash)||plan.manifest?.device_id!==device_id||!Array.isArray(plan.manifest.records)||!Array.isArray(plan.manifest.files))throw Error('INVALID_PENDING');
 return {channel,device_id,base_revision:head.revision,base_hash:head.source_sha256,source_hash:plan.hash,record_count:plan.manifest.records.length,file_count:plan.manifest.files.length,run_id};
}
export function verifyPendingReceipt({pending,receipt,head,channel,device_id,cursor}){
 if(!pending||pending.channel!==channel||pending.device_id!==device_id||!rev(pending.base_revision)||!hex(pending.base_hash)||!hex(pending.source_hash)||!Number.isSafeInteger(pending.record_count)||pending.record_count<0||!Number.isSafeInteger(pending.file_count)||pending.file_count<0||(pending.base_cursor_missing===true?(pending.base_revision!==0||!!pending.recovery||cursor!=null):(cursor?.channel!==channel||cursor.revision!==pending.base_revision||cursor.source_sha256!==pending.base_hash))||!head?.enabled||head.revision!==pending.base_revision+1||head.source_sha256!==pending.source_hash||head.record_count!==pending.record_count||head.file_count!==pending.file_count||receipt?.revision!==head.revision||receipt.source_sha256!==head.source_sha256||receipt.record_count!==head.record_count||receipt.file_count!==head.file_count||receipt.run_id!==pending.run_id)throw Error('PENDING_RECEIPT_UNVERIFIED');
 return {channel,revision:head.revision,source_sha256:head.source_sha256};
}
// The trusted server must supply the historical receipt bound to the exact run_id.
// This does not manufacture a receipt from a matching head or bypass source guards.
export function recoveryBeginRequest({grant,review,plan,head,cursor,channel,device_id,run_id,now=Date.now()}){
 if(!grant||grant.channel!==channel||grant.device_id!==device_id||cursor?.channel!==channel||grant.cursor_revision!==cursor.revision||grant.cursor_hash!==cursor.source_sha256||grant.head_revision!==head?.revision||grant.head_hash!==head.source_sha256||grant.phone_hash!==plan?.hash||plan.manifest?.device_id!==device_id||review?.status!=='OWNER_REVIEW_REQUIRED'||review.can_write!==false||review.from_revision!==cursor.revision||review.base_revision!==head.revision||review.base_sha256!==head.source_sha256||review.phone_sha256!==plan.hash||review.records?.missing?.length!==0||review.files?.missing?.length!==0||!hex(review.diff_hash)||review.diff_hash!==grant.reviewed_diff_hash||typeof grant.id!=='string'||typeof run_id!=='string'||!Number.isFinite(Date.parse(grant.expires_at))||Date.parse(grant.expires_at)<=now)throw Error('RECOVERY_REVIEW_REQUIRED');
 return {grant_id:grant.id,reviewed_diff_hash:review.diff_hash,begin:{id:run_id,base_revision:head.revision,captured_at:plan.captured_at,manifest:plan.text,sha256:plan.hash}};
}

// A recovery run starts from a reviewed head while the persisted cursor is older.
// Store the original cursor and grant binding, not a fabricated advanced cursor.
export function makeRecoveryPending({grant,review,plan,head,cursor,channel,device_id,run_id,now=Date.now()}){
 const request=recoveryBeginRequest({grant,review,plan,head,cursor,channel,device_id,run_id,now});
 const pending=makePending({channel,device_id,head,plan,run_id});
 return {request,pending:{...pending,recovery:{grant_id:grant.id,cursor_revision:cursor.revision,cursor_hash:cursor.source_sha256,reviewed_diff_hash:review.diff_hash}}};
}
export function verifyRecoveryReceipt({pending,receipt,channel,device_id,cursor}){
 const g=pending?.recovery,r=receipt?.recovery;
 if(!g||!r||cursor?.channel!==channel||cursor.revision!==g.cursor_revision||cursor.source_sha256!==g.cursor_hash||!hex(g.cursor_hash)||!rev(g.cursor_revision)||g.cursor_revision>=pending.base_revision||!hex(g.reviewed_diff_hash)||typeof g.grant_id!=='string'||!g.grant_id||r.grant_id!==g.grant_id||r.cursor_revision!==g.cursor_revision||r.cursor_hash!==g.cursor_hash||r.head_revision!==pending.base_revision||r.head_hash!==pending.base_hash||r.phone_hash!==pending.source_hash||r.reviewed_diff_hash!==g.reviewed_diff_hash)throw Error('RECOVERY_RECEIPT_UNVERIFIED');
 // Reuse all normal receipt/head checks; synthetic cursor is only an internal comparison
 // value, never persisted. Caller must atomically compare-and-swap the original cursor.
 return verifyPendingReceipt({pending,receipt,head:receipt.head,channel,device_id,cursor:{channel,revision:pending.base_revision,source_sha256:pending.base_hash}});
}
