// Independent employee-paid food expense. Only an explicitly approved packet,
// never a model draft, can create a pending reimbursement. No cash/payment writes.
import {isActive,newRecord,normKey,toKurus} from './core.js';
import {validHistoryDate} from './history-core.js';
export const EMPLOYEE_EXPENSE_FORMAT='SAHAPRO_EMPLOYEE_EXPENSE_APPROVED_V1';
export const EMPLOYEE_EXPENSE_SOURCE='remote-employee-expense-source:';
export const EMPLOYEE_EXPENSE_STORES=['personnel','customers','sites','expense_records','meta'];
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const text=(s,max=200)=>typeof s==='string'&&!!s.trim()&&s===s.trim()&&s.length<=max;
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(s);
const money=n=>typeof n==='number'&&Number.isFinite(n)&&n>0&&n<=1e9&&Math.abs(n*100-Math.round(n*100))<1e-6;
const conflict=message=>Object.assign(Error(message),{code:'OP_CONFLICT'});
export function readEmployeeExpense(p,{now=Date.now()}={}){
 if(!exact(p,['format','id','approved','row'])||p.format!==EMPLOYEE_EXPENSE_FORMAT||!uuid(p.id))throw Error('Personel yemek gideri paketi geçersiz');
 const a=p.approved,r=p.row;
 if(!exact(a,['confirmed','at','summary','paid_by_personnel','reimbursement_pending','no_cash'])||a.confirmed!==true||a.paid_by_personnel!==true||a.reimbursement_pending!==true||a.no_cash!==true||!text(a.summary,2000)||!Number.isFinite(Date.parse(a.at))||new Date(a.at).toISOString()!==a.at||Date.parse(a.at)>now+300000||now-Date.parse(a.at)>7*86400000)throw Error('Gerçek personel ödemesi, bekleyen geri ödeme ve kasasız kayıt için güncel açık onay gerekli');
 if(!exact(r,['source_key','date','personnel','customer','site','category','paid_amount','vat_status','description','raw_message'])||!text(r.source_key,120)||!validHistoryDate(r.date,new Date(now).toISOString().slice(0,10))||!text(r.personnel)||!(r.customer===null||text(r.customer))||!(r.site===null||text(r.site))||(r.site!==null&&r.customer===null)||r.category!=='Yemek'||!money(r.paid_amount)||r.vat_status!=='unknown'||!text(r.description,2000)||!text(r.raw_message,20000))throw Error('Personel, yemek gideri, tarih veya gerçek ödeme tutarı geçersiz');
 return structuredClone(p);
}
const single=(rows,name)=>{const xs=(rows||[]).filter(x=>isActive(x)&&x.active!==false&&normKey(x.name)===normKey(name));if(xs.length!==1)throw Error('Kart tek ve etkin olmalı: '+name);return xs[0];};
export function employeeExpensePlan(value,data,digest){
 const p=readEmployeeExpense(value),r=p.row;
 const person=single(data.personnel,r.personnel),customer=r.customer===null?null:single(data.customers,r.customer);
 const site=r.site===null?null:single((data.sites||[]).filter(x=>x.customer_id===customer?.id),r.site);
 const key=EMPLOYEE_EXPENSE_SOURCE+r.source_key,old=data.meta?.find(x=>x.key===key)?.value;
 if(old){
  if(old.digest!==digest||old.personnel_id!==person.id)throw conflict('Aynı gider kaynağı farklı içerikle tekrar gönderilmiş');
  const e=data.expense_records?.find(x=>x.id===old.expense_id);
  if(!e||!isActive(e)||e.history_source?.row_id!==r.source_key||e.personnel_id!==person.id||e.date!==r.date||e.category!=='Yemek'||e.payment_method!=='Personel Ödedi'||toKurus(e.amount)!==toKurus(r.paid_amount)||e.customer_id!==(customer?.id||null)||e.site_id!==(site?.id||null)||e.kdv_rate!==null||!['Bekliyor','Ödendi'].includes(e.reimbursement_status))throw conflict('Önceki gider silinmiş veya değişmiş; yeniden gider oluşturulmaz');
  return {existing:old,writes:{}};
 }
 // Deleted exact sources are not resurrected; similar active expenses need review.
 if((data.expense_records||[]).some(e=>e.history_source?.row_id===r.source_key||(isActive(e)&&e.personnel_id===person.id&&e.date===r.date&&toKurus(e.amount)===toKurus(r.paid_amount))))throw conflict('Aynı kaynak veya benzer personel gideri var; mükerrer kontrolü gerekli');
 const expense=newRecord({date:r.date,category:'Yemek',amount:r.paid_amount,net_amount:null,kdv_amount:null,kdv_rate:null,personnel_id:person.id,customer_id:customer?.id||null,site_id:site?.id||null,vehicle_id:null,company:'',payment_method:'Personel Ödedi',receipt:'Hayır',reimbursement_status:'Bekliyor',description:r.description,raw_message:r.raw_message,history_source:{row_id:r.source_key,original_row:structuredClone(r),imported_at:new Date().toISOString()}});
 const link={digest,expense_id:expense.id,personnel_id:person.id,approved:structuredClone(p.approved)};
 return {writes:{expense_records:[expense],meta:[{key,value:link}]},link};
}
export function employeeExpenseAuthority(data,channel){
 const a=data.meta?.find(x=>x.key==='remote_approved_authority')?.value;
 if(!a?.enabled||a.channel!==channel||a.employee_expenses_enabled!==true)throw Error('Personel yemek gideri aktarım izni kapalı; telefondaki aktarım ekranından açın');
}
