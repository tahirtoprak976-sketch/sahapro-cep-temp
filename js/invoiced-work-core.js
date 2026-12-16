// Explicit user-approved external invoice import. No model parsing or payment creation.
import {isActive,normKey,newRecord,calcHakedisTotals,toKurus,stableStringify} from './core.js';
import {readHistoryPackage,prepareHistory,initialHistoryChoices,HISTORY_STORES} from './history-core.js';
import {assertHakedisDocument,assertHakedisSources,captureHakedisSources,hakedisWorkSnapshot} from './hakedis-validation.js';
import {vehicleTypeInfo,vehicleTypeMatches} from './vehicle-type-core.js';
import {fuelRulesOf} from './assistant-rules.js';
import {safeAttachmentName} from './attachment-safety.js';
import {decodeActionFiles} from './remote-actions-core.js';
export const INVOICED_WORK_FORMAT='SAHAPRO_INVOICED_WORK_V1';
export const INVOICED_STORES=[...HISTORY_STORES,'hakedis','cari_movements','documents','attachments','meta'];
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const fail=m=>{throw Error(m);};
const key=s=>normKey(String(s||'')).replace(/[^a-z0-9çğıöşü]/g,'');
const money=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&Number.isSafeInteger(toKurus(x))&&x===toKurus(x)/100;
export function readInvoicedWork(p,{now=Date.now()}={}){
 if(!exact(p,['format','id','approved','row','invoice','file','target'])||p.format!==INVOICED_WORK_FORMAT||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(p.id))fail('Faturalı iş paket biçimi geçersiz');
 const a=p.approved;if(!exact(a,['confirmed','at','summary','create_customer'])||a.confirmed!==true||typeof a.create_customer!=='boolean'||typeof a.summary!=='string'||!a.summary.trim()||a.summary.length>2000||!Number.isFinite(Date.parse(a.at))||new Date(a.at).toISOString()!==a.at||Date.parse(a.at)>now+300000||now-Date.parse(a.at)>7*86400000)fail('Faturalı iş için güncel açık onay gerekli');
 const inv=p.invoice;if(!exact(inv,['number','date','ettn','net','vat_rate','vat','total'])||!/^[A-Z0-9]{3}\d{13}$/.test(inv.number)||!/^\d{4}-\d{2}-\d{2}$/.test(inv.date)||new Date(inv.date+'T12:00:00Z').toISOString().slice(0,10)!==inv.date||Date.parse(inv.date+'T00:00:00Z')>now||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(inv.ettn))||![inv.net,inv.vat,inv.total].every(money)||!(inv.net>0)||typeof inv.vat_rate!=='number'||!Number.isFinite(inv.vat_rate)||inv.vat_rate<0||inv.vat_rate>100||Math.round(toKurus(inv.net)*inv.vat_rate/100)!==toKurus(inv.vat)||toKurus(inv.net)+toKurus(inv.vat)!==toKurus(inv.total))fail('Fatura kimliği veya tutarları geçersiz');
 const pkg={format:'SAHAPRO_HISTORY_V1',title:'Onaylı faturalı iş',rows:[p.row]};if(stableStringify(readHistoryPackage(pkg))!==stableStringify(pkg)||p.row.kind!=='work'||p.row.settlement_status!=='unbilled_unpaid'||p.row.date!==inv.date||p.row.kdv_included!==false||p.row.kdv_rate!==inv.vat_rate||typeof p.row.unit_price!=='number'||!Number.isFinite(p.row.unit_price)||typeof p.row.quantity!=='number'||!Number.isFinite(p.row.quantity)||p.row.quantity<=0||Math.round(p.row.quantity*p.row.unit_price*100)!==toKurus(inv.net)||p.row.internal_work||p.row.no_charge||p.row.contract_included||p.row.included_loading)fail('İş miktarı ve fatura tutarı uyuşmuyor');
 if(!exact(p.target,['work_id','revision'])||typeof p.target.work_id!=='string'||typeof p.target.revision!=='string'||!!p.target.work_id!==!!p.target.revision||(p.target.revision&&(!Number.isFinite(Date.parse(p.target.revision))||new Date(p.target.revision).toISOString()!==p.target.revision)))fail('İş hedefi ve sürümü gerekli');
 if(!exact(p.file,['name','mime','base64','sha256'])||typeof p.file.name!=='string'||!p.file.name.trim()||p.file.name.length>200||!['image/jpeg','image/png','image/webp','application/pdf'].includes(p.file.mime)||typeof p.file.base64!=='string'||p.file.base64.length>500000||!/^[A-Za-z0-9+/]+={0,2}$/.test(p.file.base64)||!/^[a-f0-9]{64}$/.test(p.file.sha256))fail('Özgün fatura dosyası gerekli veya dosya fazla büyük');
 return structuredClone(p);
}
export async function decodeInvoiceFile(p){
 const files=await decodeActionFiles({offsets:[],documents:[{...p.file,source_key:p.row.row_id,date:p.invoice.date,category:'İrsaliye',doc_no:p.invoice.number,owner_source_key:p.row.row_id}]});return files.get(p.row.row_id);
}
export function invoicedWorkPlan(value,data,file,options={}){
 const p=readInvoicedWork(value,options),inv=p.invoice;
 if(!(file instanceof Blob)||!file.size)fail('Doğrulanmış fatura eki eksik');
 // Tombstones count: an imported invoice must not be silently resurrected.
 if((data.documents||[]).some(d=>key(d.doc_no)===key(inv.number)||(d.ettn&&key(d.ettn)===key(inv.ettn)))||(data.work_records||[]).some(w=>key(w.invoice_no)===key(inv.number)||(w.invoice_ettn&&key(w.invoice_ettn)===key(inv.ettn))))fail('Fatura zaten kayıtlı veya silinmiş; mevcut bağlantıyı inceleyin');
 if((data.attachments||[]).some(a=>a.src_sha256===p.file.sha256))fail('Fatura dosyası zaten kayıtlı');
 const customers=(data.customers||[]).filter(c=>key(c.name)===key(p.row.customer));if(customers.length>1||customers.some(c=>!isActive(c)||c.active===false||c.internal))fail('Müşteri eşleşmesi belirsiz veya pasif');
 if(!customers.length&&!p.approved.create_customer)fail('Yeni müşteri açıkça onaylanmalı');
 const pkg={format:'SAHAPRO_HISTORY_V1',title:'Onaylı faturalı iş',rows:[p.row]},choices=initialHistoryChoices(pkg).map(c=>({...c,include:true}));
 let base=data,old=null;
 if(p.target.work_id){old=(data.work_records||[]).find(w=>w.id===p.target.work_id);if(!old||!isActive(old)||old.updated_at!==p.target.revision||old.invoice_no||old.price_snapshot?.locked)fail('Hedef iş değişmiş veya faturalı');base={...data,work_records:data.work_records.filter(w=>w.id!==old.id)};}
 const plan=prepareHistory(pkg,choices,base,{allowNew:p.approved.create_customer});if(!plan.ready)fail(plan.errors.join('\n')||'Faturalı iş hazır değil');
 if(plan.newCards.some(c=>c.store!=='customers'||key(c.name)!==key(p.row.customer)))fail('Onaylanmamış yeni kart');
 let work=plan.writes.work_records[0];if(!work)fail('İş hazırlanamadı');
 const vehicle=(data.vehicles||[]).find(v=>v.id===work.vehicle_id);if(!vehicle||!isActive(vehicle)||vehicle.active===false||vehicleTypeInfo(vehicle).conflict||(p.row.vehicle_type&&!vehicleTypeMatches(p.row.vehicle_type,{vehicle_type:vehicle.type,vehicle_name:vehicle.name,vehicle_type_review:vehicle.type_review})))fail('Araç kartı pasif veya türü çelişkili');
 if(customers.some(c=>fuelRulesOf(c).length))fail('Mazot karşılığı müşteri fatura aktarımı ayrı incelenmeli');
 if(old){for(const k of ['customer_id','vehicle_id','personnel_id','date','quantity','unit','work_type'])if(stableStringify(old[k]??null)!==stableStringify(work[k]??null))fail('Hedef iş alanları uyuşmuyor');if(['unit_price','amount','kdv_rate','kdv_included','formula','first_hour_price','next_hour_price'].some(k=>stableStringify(old.price_snapshot?.[k]??null)!==stableStringify(work.price_snapshot?.[k]??null)))fail('Hedef işin fiyatı değiştirilemez');if(['total','kdv'].some(k=>old.price_snapshot?.[k]!=null&&old.price_snapshot[k]!==work.price_snapshot[k]))fail('Hedef işin kayıtlı toplamı fatura ile çelişiyor');if(old.price_snapshot?.currency&&!['TRY','TL'].includes(old.price_snapshot.currency))fail('Yabancı para fatura aktarımı desteklenmiyor');work=structuredClone(old);}
 const cid=work.customer_id;
 // A pre-existing independent debit may already represent this invoice. Never guess.
 if((data.cari_movements||[]).some(m=>m.customer_id===cid&&isActive(m)&&Number(m.amount)>0))fail('Müşteride mevcut borç var; fatura/alacak eşleşmesi elle incelenmeli');
 if((data.work_records||[]).some(w=>w.id!==old?.id&&w.customer_id===cid&&w.date===work.date))fail('Aynı gün müşteri işi var; yeni iş yerine kesin hedefi seçin');
 if((data.hakedis||[]).some(h=>(h.items||[]).some(i=>i.work_record_id===work.id)))fail('İş mevcut hakedişe bağlı');
 const doc=newRecord({category:'Fatura',owner_type:'customer',owner_id:cid,customer_id:cid,date:inv.date,doc_no:inv.number,title:'Kesilmiş satış faturası',amount:inv.total,ettn:inv.ettn,note:'Kullanıcı onaylı faturalı iş; tek cari bağlantı.'});
 Object.assign(work,{invoice_no:inv.number,invoice_date:inv.date,invoice_doc_id:doc.id,invoice_ettn:inv.ettn});
 const totals=calcHakedisTotals([{...work.price_snapshot,work_record_id:work.id,quantity:work.quantity,unit:work.unit}]);if(toKurus(totals.grand)!==toKurus(inv.total)||toKurus(totals.subtotal)!==toKurus(inv.net)||toKurus(totals.kdv)!==toKurus(inv.vat))fail('Muhasebe toplamı faturayla uyuşmuyor');
 const all={...data,customers:[...(data.customers||[]),...plan.writes.customers],work_records:[...(data.work_records||[]).filter(w=>w.id!==work.id),work]};
 const claim=newRecord({status:'Taslak',customer_id:cid,site_id:work.site_id||null,created_date:inv.date,date_from:work.date,date_to:work.date,hakedis_no:Math.max(0,...(data.hakedis||[]).map(h=>Number(h.hakedis_no)||0))+1,items:captureHakedisSources(totals.lines,all.work_records),subtotal:totals.subtotal,kdv_total:totals.kdv,grand_total:totals.grand,invoice_doc_id:doc.id,note:'Kesilmiş fatura muhasebe bağlantısı: '+inv.number});
 assertHakedisDocument(claim);assertHakedisSources(claim,all);claim.status='Kesinleşti';claim.finalized_at=claim.updated_at;work.price_snapshot=hakedisWorkSnapshot(claim.items[0]);if(old)work.updated_at=new Date(Math.max(Date.now(),Date.parse(old.updated_at)+1)).toISOString();
 const movement=newRecord({date:inv.date,customer_id:cid,type:'Hakedis',amount:inv.total,ref_id:claim.id,note:'Fatura '+inv.number+' · tek muhasebe kaydı'});
 const attachment={id:crypto.randomUUID(),record_type:'document',record_id:doc.id,name:safeAttachmentName(p.file.name,file.type),type:file.type,size:file.size,blob:file,src_sha256:p.file.sha256,derived_of:null,kind:'scan_original',created_at:new Date().toISOString()};
 return {writes:{customers:plan.writes.customers,work_records:[work],hakedis:[claim],cari_movements:[movement],documents:[doc],attachments:[attachment]},existing_work:!!old};
}
