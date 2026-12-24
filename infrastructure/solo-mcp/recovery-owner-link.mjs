// Candidate binding for recovery-controller reviewOwner. The user must have
// independently approved the exact server-reviewed diff; no phone self-issuance.
export async function requestReviewedGrant({call,review,head,cursor,plan}){
 if(typeof call!=='function'||review?.status!=='OWNER_REVIEW_REQUIRED'||review.can_write!==false||review.phone_sha256!==plan?.hash||review.base_revision!==head?.revision||review.base_sha256!==head.source_sha256||review.from_revision!==cursor?.revision)throw Error('RECOVERY_REVIEW_REQUIRED');
 const answer=await call('recovery_grant',{cursor_revision:cursor.revision,cursor_hash:cursor.source_sha256,head_revision:head.revision,phone_hash:plan.hash,reviewed_diff_hash:review.diff_hash});
 if(answer?.state!=='approved'||!answer.grant)throw Error('RECOVERY_OWNER_GRANT_PENDING');
 return answer.grant;
}
export async function requestServerReview({call,plan,cursor}){
 if(typeof call!=='function'||!cursor||!plan?.text||!plan.hash)throw Error('RECOVERY_REVIEW_REQUIRED');
 const review=await call('recovery_review',{manifest:plan.text,sha256:plan.hash,cursor_revision:cursor.revision,cursor_hash:cursor.source_sha256});
 if(review?.phone_sha256!==plan.hash||review.from_revision!==cursor.revision||review.can_write!==false||review.primary_ready!==false||!['OWNER_REVIEW_REQUIRED','BLOCKED_SOURCE_REMOVAL'].includes(review.status))throw Error('RECOVERY_REVIEW_REQUIRED');
 return review;
}
