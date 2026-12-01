import {isActive,toKurus,fromKurus} from './core.js';
// Work keeps its owner snapshot: changing a vehicle owner must not move old debt.
export function rentalAccount(data,id){
 const works=(data.work_records||[]).filter(w=>isActive(w)&&w.contractor_id===id);
 const bills=(data.payables||[]).filter(b=>isActive(b)&&b.status!=='İptal'&&b.party_type==='contractor'&&b.party_id===id);
 const payments=(data.supplier_payments||[]).filter(p=>isActive(p)&&p.party_type==='contractor'&&p.party_id===id);
 const linked=new Set(bills.flatMap(b=>(b.items||[]).map(i=>i.work_record_id).filter(Boolean)));
 const total=bills.reduce((s,b)=>s+toKurus(b.gross_total),0),paid=payments.reduce((s,p)=>s+toKurus(p.amount),0);
 return {works,bills,payments,pending:works.filter(w=>!linked.has(w.id)),total:fromKurus(total),paid:fromKurus(paid),remaining:fromKurus(total-paid)};
}
export function rentalOwnerPatch(ownership,owner,contractors){
 if(ownership!=='Taşeron')return {ownership:'Özmal',contractor_id:null};
 if(!contractors.some(c=>c.id===owner&&isActive(c)&&c.active!==false))throw Error('Kiralık araç için araç sahibi / taşeron seçin');
 return {ownership:'Taşeron',contractor_id:owner};
}
export function rentalCostURL(w){
 const q=new URLSearchParams({party_type:'contractor',party_id:w.contractor_id,customer_id:w.customer_id||'',vehicle_id:w.vehicle_id||'',work_record_id:w.id,cost_category:'Taşeron',date:w.date});
 if(w.site_id)q.set('site_id',w.site_id);
 return '#/alislar/new?'+q;
}
