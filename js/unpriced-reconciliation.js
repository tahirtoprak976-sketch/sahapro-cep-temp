import {hakedisPdfDetails} from './hakedis-pdf-details.js';
// Read-only quantity reconciliation. Never creates a claim, price, VAT or balance.
import {isActive,stableStringify,uuid,trDate} from './core.js';
import {validDate} from './driver-delivery.js';
import {hakedisNumber} from './hakedis-validation.js';
const fail=message=>{throw Object.assign(Error(message),{code:'RECONCILIATION_REVIEW'});};
const scope=s=>({customer_id:s.customer_id||'',site_id:s.site_id||'',date_from:s.date_from,date_to:s.date_to});
const fields=i=>({work_record_id:i.work_record_id,date:i.date,customer_id:i.customer_id||'',site_id:i.site_id||'',vehicle_id:i.vehicle_id||'',quantity:hakedisNumber(i.quantity),unit:i.unit,work_type:i.work_type||i.work_text||'',material:i.material||''});
const namesOf=d=>Object.fromEntries(['customers','sites','vehicles'].map(store=>[store,Object.fromEntries((d[store]||[]).filter(isActive).map(r=>[r.id,r.name]))]));
function validate(h,names){
 if(!h.customer_id||!names.customers?.[h.customer_id])fail('Mutabakat müşterisi doğrulanamadı. Müşteriyi yeniden seçin.');
 if(!validDate(h.date_from)||!validDate(h.date_to)||h.date_from>h.date_to)fail('Mutabakat için geçerli başlangıç ve bitiş tarihi seçin.');
 if(h.site_id&&!names.sites?.[h.site_id])fail('Mutabakat şantiyesi doğrulanamadı. Şantiyeyi yeniden seçin.');
 if(!Array.isArray(h.items)||!h.items.length)fail('Mutabakat için en az bir iş seçin.');
 const seen=new Set();
 for(const i of h.items){
  if(i.work_record_id){if(seen.has(i.work_record_id))fail('Aynı iş mutabakata iki kez eklenemez.');seen.add(i.work_record_id);}
  if(i.customer_id&&i.customer_id!==h.customer_id)fail('Seçili işler ile mutabakat müşterisi uyuşmuyor. İşleri yeniden getirin.');
  if(h.site_id&&(i.site_id||'')!==h.site_id)fail('Seçili işler ile mutabakat şantiyesi uyuşmuyor. İşleri yeniden getirin.');
  if(!validDate(i.date)||i.date<h.date_from||i.date>h.date_to||!(hakedisNumber(i.quantity)>0)||!String(i.unit||'').trim())fail('Seçili işin tarih, miktar veya birimi doğrulanamadı. İşleri yeniden getirin.');
 }
}
export function prepareUnpricedReconciliation(data,selection,items,{claimId=null,expectedClaim=null}={}){
 const names=namesOf(data),s=scope(selection),customer=(data.customers||[]).find(c=>isActive(c)&&c.id===s.customer_id);
 if(!customer)fail('Mutabakat müşterisi artık kullanılamıyor. İşleri yeniden getirin.');
 const site=s.site_id&&(data.sites||[]).find(r=>isActive(r)&&r.id===s.site_id);
 if(s.site_id&&(!site||site.customer_id!==s.customer_id))fail('Şantiye seçilen müşteriye ait değil. İşleri yeniden getirin.');
 let rows;
 if(claimId){
  const current=(data.hakedis||[]).find(r=>isActive(r)&&r.id===claimId);
  const projection=h=>({scope:scope(h),items:(h.items||[]).map(fields)});
  if(!current||!expectedClaim||stableStringify(projection(current))!==stableStringify(projection(expectedClaim)))fail('Hakediş dökümü değişti. Kaydı yeniden açıp kontrol edin.');
  rows=current.items.map(i=>({...fields(i),site_name:i.site_name||names.sites[i.site_id]||'',vehicle_name:i.vehicle_name||names.vehicles[i.vehicle_id]||''}));
 }else{
  if(!Array.isArray(items)||!items.length)fail('Mutabakat için en az bir iş seçin.');
  rows=items.map(i=>{
   const matches=(data.work_records||[]).filter(w=>isActive(w)&&w.id===i.work_record_id);
   if(matches.length!==1)fail('Seçili iş artık bulunamıyor. İşleri yeniden getirin.');
   const w=matches[0],actual={...w,work_record_id:w.id};
   if(stableStringify(fields(actual))!==stableStringify(fields(i)))fail('Seçili iş değişti. İşleri yeniden getirip kontrol edin.');
   return {...fields(actual),site_name:names.sites[w.site_id]||'',vehicle_name:names.vehicles[w.vehicle_id]||''};
  });
 }
 const h={...s,items:rows};validate(h,names);
 for(const r of rows){
  const actualSite=r.site_id&&(data.sites||[]).find(x=>isActive(x)&&x.id===r.site_id);
  if(r.site_id&&(!actualSite||actualSite.customer_id!==s.customer_id))fail('Seçili işin şantiye/müşteri bağlantısı doğrulanamadı.');
 }
 rows.sort((a,b)=>a.date.localeCompare(b.date)||String(a.work_record_id||'').localeCompare(String(b.work_record_id||'')));
 const details=hakedisPdfDetails(h,names,data,{pricesHidden:true});
 return {h,names,details,key:stableStringify({h,details,customer:names.customers[s.customer_id],sites:rows.map(r=>names.sites[r.site_id]||''),headerSite:names.sites[s.site_id]||''})};
}
const safe=s=>{
 const cleaned=String(s||'').normalize('NFKC').replace(/[^\p{L}\p{N} _.-]/gu,'_').replace(/\s+/g,'_').replace(/^\.+/,'');
 let name='';for(const ch of cleaned){if(new TextEncoder().encode(name+ch).length>60)break;name+=ch;}
 return name||'Tum_Santiyeler';
};
export function unpricedReconciliationSpec(h,names,{data=null,details=null}={}){
 validate(h,names);
 details ||= hakedisPdfDetails(h,names,data,{pricesHidden:true});
 // Letters-only random suffix: separate exports cannot reuse an Android download name.
 const token=uuid().replace(/-/g,'').slice(0,16).split('').map(c=>String.fromCharCode(65+parseInt(c,16))).join('');
 const customer=names.customers[h.customer_id],sites=new Map(h.items.map(i=>[i.site_id||('name:'+(i.site_name||'')),i.site_name||names.sites?.[i.site_id]||'']));
 const onlySite=sites.size===1?[...sites.values()][0]:'';
 const site=names.sites?.[h.site_id]||onlySite||(sites.size>1?'Birden çok şantiye · iş satırlarında':'Şantiye belirtilmemiş');
 const fileSite=names.sites?.[h.site_id]||onlySite||(sites.size>1?'Coklu_Santiye':'Santiye_Belirtilmemis');
 return {template:'reconciliation',title:'İş / Miktar Mutabakatı',audience:'customer',filename:`SAHAPRO_Mutabakat_${safe(customer)}_${safe(fileSite)}_${h.date_from}_${h.date_to}_${token}.pdf`,orientation:'landscape',sections:[{pairs:[['Müşteri',customer],['Şantiye',site],['Dönem',trDate(h.date_from)+' — '+trDate(h.date_to)],['İş sayısı',String(h.items.length)],...details.pairs]},{headers:['Tarih','İş / Şantiye','Araç','Miktar','Birim'],widths:[15,40,20,12,13],rows:h.items.map(i=>[trDate(i.date),[i.site_name,i.work_type||i.work_text,i.material].filter(Boolean).join(' · '),i.vehicle_name||'—',hakedisNumber(i.quantity).toLocaleString('tr-TR',{maximumFractionDigits:20}),i.unit])},...details.sections,{keepWithSignatures:true,text:'Yalnız yapılan iş ve miktar mutabakatıdır; fiyat onayı veya cari borç kaydı değildir.'}],signatures:['İşveren Kontrolü','Yüklenici']};
}
export async function exportUnpricedReconciliation({db,selection,items,isCurrent,claimId=null,expectedClaim=null}){
 const {buildDocument}=await import('./document-engine.js'),{downloadBlob}=await import('./ui.js');
 const prepare=()=>db.dumpAll().then(d=>prepareUnpricedReconciliation(d,selection,items,{claimId,expectedClaim}));
 if(!isCurrent())fail('Seçim değişti. İşleri yeniden getirin; PDF hazırlanmadı.');
 const prepared=await prepare();if(!isCurrent())fail('Seçim değişti. İşleri yeniden getirin; PDF hazırlanmadı.');
 const spec=unpricedReconciliationSpec(prepared.h,prepared.names,{details:prepared.details}),blob=await buildDocument(spec);
 const latest=await prepare();
 if(!isCurrent()||latest.key!==prepared.key)fail('İşler veya müşteri bilgisi değişti. Yeniden kontrol edin; PDF indirilmedi.');
 downloadBlob(blob,spec.filename);
 return {filename:spec.filename,site:spec.sections[0].pairs[1][1],customer:prepared.names.customers[selection.customer_id],count:prepared.h.items.length};
}
