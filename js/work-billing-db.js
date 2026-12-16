import {transaction} from './enterprise-db.js';
import {createBillingPlan,linkExistingBillingPlan} from './work-billing-core.js';
const stores=['work_records','customers','sites','vehicles','hakedis','slips','cash_records','dump_entries','payables','cost_allocations','expense_records','maintenance_records','fuel_records'];
export async function saveWorkBilling(fields,{localApproval=false,canWrite=()=>false}={}){
 if(localApproval!==true||!canWrite())throw Error('Önizlemeyi kontrol edip ayrıca Kaydet seçin.');
 return transaction(stores,(data,t)=>{
  if(!canWrite())throw Error('Oturum kapandı; kayıt yazılmadı.');
  const result=fields.existing_work_id?linkExistingBillingPlan(data,fields):createBillingPlan(data,fields);
  if(result.existing)return {...result.existing,_existing:true};
  if(result.before)t.put('work_records',result.record);else t.add('work_records',result.record);
  return result.record;
 },{action:'work_billing'});
}
