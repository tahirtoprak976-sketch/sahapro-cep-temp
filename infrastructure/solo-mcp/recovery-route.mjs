// Fixed, allowlisted routing. No client-provided RPC name, SQL or URL.
export function rpcName(action){
 switch(action){
  case 'status':case 'begin':case 'records':case 'file':case 'finish':return 'solo_live_mirror';
  case 'confirm':return 'solo_mirror_confirm';
  case 'recovery_begin':return 'solo_mirror_recovery_begin';
  case 'recovery_cancel':return 'solo_mirror_recovery_cancel';
  case 'recovery_grant':return 'solo_mirror_recovery_grant';
  case 'recovery_review':return 'solo_mirror_recovery_review';
  case 'receipt':return 'solo_mirror_receipt';
  default:throw Error('INVALID_ACTION');
 }
}
