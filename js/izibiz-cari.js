import {customerBalances} from './collect-core.js';
import {toKurus,isActive} from './core.js';
import {prepare} from './izibiz-test.js';

// All money crossing the adapter boundary is integer kuruş. No payment is inferred.
export function applyVerified(source,claimId,receipt) {
  const d=structuredClone(source);
  const h=d.hakedis.find(row=>row.id===claimId);
  if (!h || !receipt || receipt.claim!==claimId || receipt.customer!==h.customer_id ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(receipt.uid) ||
      !/^(SFT|SAT)\d{13}$/.test(receipt.no) ||
      !(receipt.no.startsWith('SAT')?['120 RAPORLANACAK','130 RAPORLANDI']:['SEND - SUCCEED']).includes(receipt.state) ||
      !receipt.xmlVerified || !receipt.pdfVerified)
    throw Error('Doğrulanmış test belgesi gerekli');
  const doc=prepare(d,claimId);
  const cut=doc.tax?.withheld??0;
  if (receipt.gross!==doc.total || receipt.withheld!==cut || receipt.payable!==doc.total-cut)
    throw Error('Tutar uyuşmazlığı');
  const jobs=new Set(h.items.map(i=>i.work_record_id));
  d.documents??=[];
  if(d.documents.some(x=>x.ettn===receipt.uid||x.doc_no===receipt.no||x.hakedis_id===claimId||
      x.work_ids?.some(id=>jobs.has(id))))throw Error('Fatura zaten kayıtlı');
  if (d.cari_movements.some(m=>m.ref_id===claimId&&isActive(m)&&m.type!=='Hakedis'))
    throw Error('Bağlı hareket incelenmeli');
  const balance=()=>toKurus(customerBalances(d).bal[h.customer_id]);
  const before=balance();
  const charge=d.cari_movements.find(m=>m.ref_id===claimId&&m.type==='Hakedis'&&isActive(m));
  const info={invoice_no:receipt.no,ettn:receipt.uid,invoice_date:receipt.day,invoice_doc_id:'sandbox:'+receipt.uid};
  Object.assign(h,info);
  Object.assign(charge,info);
  for(const id of jobs){
    const found=d.work_records.filter(w=>w.id===id&&isActive(w));
    if(found.length!==1||found[0].ettn)throw Error('Kaynak iş belirsiz');
    Object.assign(found[0],info);
  }
  const docId='sandbox:'+receipt.uid;
  d.documents.push({id:docId,category:'Fatura',owner_type:'customer',owner_id:h.customer_id,title:'Fatura',customer_id:h.customer_id,hakedis_id:claimId,
    work_ids:[...jobs],date:receipt.day,doc_no:receipt.no,ettn:receipt.uid,amount:receipt.payable/100,
    gross:receipt.gross/100,withheld:cut/100});
  if(cut) d.cari_movements.push({id:'tev:'+claimId,customer_id:h.customer_id,type:'Duzeltme',
    ref_id:claimId,date:receipt.day,amount:-cut/100,ettn:receipt.uid,invoice_no:receipt.no,
    note:'KDV tevkifatı '+doc.tax.code+' '+doc.tax.rate});
  const after=balance();
  if(after!==before-cut)throw Error('Cari farkı');
  return {data:d,before,after};
}

// Events come only from the trusted sandbox reconciliation process.
// Cancelling a document does not cancel the underlying claim.
export function reverseVerified(source,event) {
  const d=structuredClone(source);
  const doc=d.documents.find(x=>x.ettn===event.original);
  if(!doc || event.customer!==doc.customer_id || doc.doc_no!==event.originalNo ||
     !['CANCEL','RETURN','PARTIAL'].includes(event.type) || !event.day || !event.id)
    throw Error('Kaynak belge uyumsuz');
  d.invoice_events??=[];
  const old=d.invoice_events.find(e=>e.id===event.id);
  if(old){
    if(JSON.stringify(old)!==JSON.stringify(event))throw Error('Çakışan işlem');
    return d;
  }
  if(doc.reversal)throw Error('Belge kapalı');
  const cancel=event.type==='CANCEL';
  const partial=event.type==='PARTIAL';
  const credited=d.invoice_events.filter(e=>e.original===doc.ettn&&e.type==='PARTIAL').reduce((n,e)=>n+e.payable,0);
  const remaining=toKurus(doc.amount)-credited;
  if(!partial&&credited)throw Error('Önceki kısmi iade mevcut');
  if(partial&&(!Number.isSafeInteger(event.payable)||event.payable<=0||event.payable>remaining||
      event.state!=='PARTIAL_VERIFIED'))throw Error('Kısmi iade tutarı');
  if(cancel){
    if(event.state!==(doc.doc_no.startsWith('SAT')?'ARCHIVE_CONFIRMED':'EXTERNAL_CONFIRMED'))
      throw Error('İptal onayı bekliyor');
  }else if((!partial&&(event.state!=='RETURN_VERIFIED'||event.payable!==toKurus(doc.amount)))||
      event.invoiceType!==(doc.withheld?'TEVKIFATIADE':'IADE') ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(event.id) ||
      !/^SFT\d{13}$/.test(event.no)||d.documents.some(x=>x.ettn===event.id||x.doc_no===event.no))
    throw Error('İade doğrulanmadı');
  const delta=cancel?toKurus(doc.withheld):-event.payable;
  const before=toKurus(customerBalances(d).bal[doc.customer_id]);
  if(!partial||event.payable===remaining) doc.reversal=event.id;
  if(partial)doc.remaining_kurus=remaining-event.payable;
  doc.invoice_status=cancel?'İptal edildi':partial&&event.payable<remaining?'Kısmi iade':'Tam iade';
  if(!cancel)d.documents.push({id:'sandbox:'+event.id,category:'Fatura',owner_type:'customer',
    owner_id:doc.customer_id,customer_id:doc.customer_id,ettn:event.id,doc_no:event.no,
    title:'İade',date:event.day,original_ettn:doc.ettn,amount:delta/100});
  if(delta)d.cari_movements.push({id:'reverse:'+event.id,type:'Duzeltme',amount:delta/100,
    customer_id:doc.customer_id,date:event.day,ref_id:doc.hakedis_id,ettn:doc.ettn,note:doc.invoice_status});
  for(const row of [...d.hakedis,...d.work_records])if(row.ettn===doc.ettn)
    row.invoice_status=doc.invoice_status;
  d.invoice_events.push(event);
  if(toKurus(customerBalances(d).bal[doc.customer_id])!==before+delta)throw Error('Ters kayıt farkı');
  return d;
}
