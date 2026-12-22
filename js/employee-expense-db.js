import * as db from './db.js';
import {transaction} from './enterprise-db.js';
import {backupBeforeHistoryImport} from './backup.js';
import {paidDigest} from './paid-work-core.js';
import {newRecord,nowISO} from './core.js';
import {readEmployeeExpense,employeeExpensePlan,employeeExpenseAuthority,EMPLOYEE_EXPENSE_STORES} from './employee-expense-core.js';
const conflict=()=>Object.assign(Error('Paket numarası farklı içerikle tekrar kullanılmış'),{code:'OP_CONFLICT'});
export async function commitEmployeeExpense(value,channel,{canWrite=()=>false}={}){
 const p=readEmployeeExpense(value),digest=await paidDigest(p),key='remote-approved:'+channel+':'+p.id;
 const snapshot=Object.fromEntries(await Promise.all(EMPLOYEE_EXPENSE_STORES.map(async s=>[s,await db.getAll(s)])));
 if(!canWrite())throw Error('Oturum uygun değil');employeeExpenseAuthority(snapshot,channel);
 const previous=snapshot.meta.find(x=>x.key===key)?.value;
 if(previous&&previous.digest!==digest)throw conflict();
 const preview=employeeExpensePlan(p,snapshot,digest);
 if(previous){if(!preview.existing||previous.record_ids?.[0]!==preview.existing.expense_id)throw conflict();return {...previous,replayed:true};}
 if(preview.existing)throw Error('Önceki işlem makbuzu eksik; gideri inceleyin');
 await backupBeforeHistoryImport(db);
 return transaction(EMPLOYEE_EXPENSE_STORES,(data,t)=>{
  if(!canWrite())throw Error('Oturum kapandı');employeeExpenseAuthority(data,channel);
  const old=data.meta.find(x=>x.key===key)?.value;if(old&&old.digest!==digest)throw conflict();
  const plan=employeeExpensePlan(p,data,digest);
  if(old){if(!plan.existing||old.record_ids?.[0]!==plan.existing.expense_id)throw conflict();return {...old,replayed:true};}
  if(plan.existing)throw Error('Önceki işlem makbuzu eksik; gideri inceleyin');
  for(const [store,rows]of Object.entries(plan.writes))for(const row of rows)t.add(store,row);
  const result={id:p.id,channel,digest,at:nowISO(),status:'saved',batch_id:newRecord().id,works:0,fuels:0,cards:0,expenses:1,cash:0,amount:p.row.paid_amount,vat_status:'unknown',reimbursement_status:'Bekliyor',record_ids:[plan.link.expense_id]};
  t.put('meta',{key,value:result});return result;
 });
}
// This permission is opt-in, independent of the existing work/fuel and document scopes.
export async function setEmployeeExpensesEnabled(enabled){
 if(typeof enabled!=='boolean')throw Error('İzin geçersiz');
 return transaction(['meta'],(data,t)=>{const a=data.meta.find(x=>x.key==='remote_approved_authority')?.value;if(!a?.enabled)throw Error('Aktarım bağlantısı kapalı');t.put('meta',{key:'remote_approved_authority',value:{...a,employee_expenses_enabled:enabled,employee_expenses_at:nowISO()}});});
}
