// Read-only customer PDF projection. No storage, prices, source inference or migration.
import {isActive,fmtNum,trDate} from './core.js';
import {resolveWorkTonnage} from './work-tonnage.js';
import {signedSlipLabels} from './digital-slip-core.js';
const number=v=>['number','string'].includes(typeof v)&&String(v).trim()!==''&&Number.isFinite(Number(v))?Number(v):null;
const text=v=>typeof v==='string'?v.replace(/[\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim().slice(0,240):'';
const eq=(a,b)=>(a??null)===(b??null);
const named=(data,store,id)=>text((data?.[store]||[]).find(r=>r.id===id&&isActive(r))?.name);
const priced=i=>i.formula==='CRANE_FIRST_HOUR'?number(i.first_hour_price)!=null&&Number(i.first_hour_price)>=0&&(Number(i.quantity)<=1||number(i.next_hour_price)!=null&&Number(i.next_hour_price)>=0):number(i.unit_price)!=null&&Number(i.unit_price)>=0;
export const hakedisPriceKnown=priced;
export function hakedisPdfDetails(h,names={},data=null,{pricesHidden=false}={}){
 const rows=[],units={},seen=new Set(),warnings=new Set();let knownTon=0,estimatedTon=0,missingTon=0,uncertainTon=0,extra=0,live=0,missingPrices=0;
 const labels=data?signedSlipLabels(data):new Map();
 for(const item of h.items||[]){
  const candidates=(data?.work_records||[]).filter(w=>w.id===item.work_record_id&&isActive(w));
  const w=candidates.length===1?candidates[0]:null;
  const matches=w&&w.customer_id===h.customer_id&&(!item.customer_id||item.customer_id===h.customer_id)&&['date','site_id','vehicle_id','unit'].every(k=>eq(w[k],item[k]))&&number(w.quantity)===number(item.quantity)&&['work_type','material'].every(k=>!(k in item)||eq(w[k]||null,item[k]||null));
  // A mismatching or ambiguous source cannot enrich another client's frozen line.
  const source=matches?w:item;
  if(data&&item.work_record_id&&!matches)warnings.add('Bazı kaynak işler bulunamadı veya hakediş kapsamıyla uyuşmuyor; bu kalemlere güncel fiş/güzergâh/tonaj eklenmedi.');
  if(matches)live++;
  const fee=item.billing_only===true||matches&&w.billing_only===true;
  const duplicate=!!item.work_record_id&&seen.has(item.work_record_id);if(item.work_record_id)seen.add(item.work_record_id);
  if(duplicate)warnings.add('Aynı iş kimliği birden çok kalemde bulunuyor; fiziksel miktar ve tonaj bir kez sayıldı. Kayıtlı parasal tutarlar değiştirilmedi.');
  const q=number(item.quantity),valid=q!=null&&q>0&&(item.unit!=='Sefer'||Number.isSafeInteger(q));
  if(!valid)warnings.add('Geçersiz veya eksik miktar fiziksel özete katılmadı.');
  if(!fee&&!duplicate&&valid)units[item.unit||'Birim belirtilmedi']=(units[item.unit||'Birim belirtilmedi']||0)+q;
  if(fee)extra++;
  const tonRaw=number(source.tonnage),estimated=source.tonnage_estimated===true||source.tonnage_status==='estimated'||/tahmin/i.test(text(source.tonnage_source));
  const weight=resolveWorkTonnage({...source,quantity:item.quantity,unit:item.unit,tonnage:tonRaw>0?tonRaw:null});
  const bulk=item.unit==='Ton'||item.unit==='Sefer'&&/mıcır|micir|kum|gravak|agrega/i.test([item.work_type,item.material,source.work_type,source.material].join(' '));
  let ton='—';
  if(!fee&&!duplicate&&valid&&bulk){
   if(weight.uncertain){uncertainTon++;ton=fmtNum(tonRaw)+' ton (tek sefer/toplam kapsamı belirsiz)';}
   else if(weight.totalTon!=null&&Number.isFinite(weight.totalTon)&&weight.totalTon>0){
    if(estimated){estimatedTon+=weight.totalTon;ton='Yaklaşık '+fmtNum(weight.totalTon)+' ton';}
    else{knownTon+=weight.totalTon;ton=fmtNum(weight.totalTon)+' ton'+(weight.scope==='per_trip'&&q>1?' (sefer başı × miktar)':'');}
   }else{missingTon++;ton='Tonaj belirtilmemiş';}
  }
  if(fee)ton='Fiziksel kayıtta';if(duplicate)ton='Yukarıda sayıldı';
  const slips=new Set([text(source.slip_no),text(source.digital_slip_no)].filter(Boolean));
  if(matches){for(const n of labels.get(w.id)||[])slips.add(n);
   for(const doc of data.documents||[])if(isActive(doc)&&doc.category==='Döküm Fişi'&&doc.owner_type==='work'&&doc.owner_id===w.id&&(!doc.work_record_id||doc.work_record_id===w.id)&&(!doc.customer_id||doc.customer_id===h.customer_id)&&(!doc.date||doc.date===item.date))if(text(doc.doc_no))slips.add(text(doc.doc_no));
  }
  const from=text(source.quarry)||named(data,'quarries',source.quarry_id),to=text(source.dump_area)||named(data,'dump_sites',source.dump_site_id)||text(item.site_name)||text(names.sites?.[item.site_id]);
  const route=fee?'Fiziksel kayıtta':[from,to].filter(Boolean).join(' → ')||'Güzergâh belirtilmemiş';
  // description/raw_message/internal_note may contain an entire multi-client WhatsApp batch.
  const note=text(source.customer_note)||[text(item.work_type||item.work_text),text(item.material)].filter(Boolean).join(' · ')||'Açıklama belirtilmemiş';
  if(!pricesHidden&&!priced(item))missingPrices++;
  rows.push([trDate(item.date),text(item.vehicle_name)||text(names.vehicles?.[item.vehicle_id])||'Araç belirtilmemiş',valid?fmtNum(q)+' '+text(item.unit):'Miktar belirtilmemiş',fee?'Fiziksel kayıtta':[...slips].join(' · ')||'Fiş no belirtilmemiş',route,ton,note,fee?'Ek müşteri bedeli; yeni sefer değil':!pricesHidden&&!priced(item)?'Birim fiyat eksik; inceleme gerekli':'']);
 }
 if(uncertainTon)warnings.add(`${uncertainTon} kalemde tonajın tek sefer mi toplam mı olduğu belirsiz; doğrulanmış ton toplamına katılmadı.`);
 if(missingTon)warnings.add(`${missingTon} nakliye kaleminin tonajı eksik; ton toplamı tamamlanmış değildir.`);
 if(estimatedTon)warnings.add('Tahmini tonaj ayrı gösterildi; doğrulanmış ton toplamına eklenmedi.');
 const missingTotals=!pricesHidden&&['subtotal','kdv_total','grand_total'].some(k=>number(h[k])==null||Number(h[k])<0);
 if(missingTotals)warnings.add('Kayıtlı parasal toplam eksik/geçersiz; eksik değer sıfıra çevrilmedi veya yeniden hesaplanmadı.');
 if(missingPrices)warnings.add(`${missingPrices} kalemin birim fiyatı eksik/geçersiz. Kayıtlı parasal özet değiştirilmedi; bu belge kesin fiyat onayı için uygun değildir. Fiyatsız mutabakat kullanılabilir.`);
 if(pricesHidden)warnings.add('Fiyatlar bu mutabakatta gösterilmiyor; parasal toplam hesaplanmadı.');
 const pairs=Object.entries(units).map(([u,n])=>['Toplam '+u.toLocaleLowerCase('tr-TR'),fmtNum(n)+' '+u]);
 if(knownTon)pairs.push(['Doğrulanmış tonaj',fmtNum(knownTon)+' ton']);
 if(estimatedTon)pairs.push(['Tahmini tonaj (ayrı)',fmtNum(estimatedTon)+' ton']);
 if(extra)pairs.push(['Ek müşteri bedeli',String(extra)+' kalem; fiziksel miktara eklenmez']);
 const sections=[{title:'Fiş, Güzergâh ve Çalışma Ayrıntıları',headers:['Tarih','Araç','Miktar','Fiş no','Güzergâh','Tonaj','Kısa açıklama','Kontrol notu'],widths:[11,14,13,18,24,22,25,18],rows}];
 if(live)sections.push({layout:'notice',text:pricesHidden?'Fiş, güzergâh ve tonaj bilgileri güncel iş kayıtlarından alınmıştır. Miktarlar bu mutabakatta seçili işlere aittir.':'Ek bilgiler PDF hazırlanırken güncel iş/fiş kayıtlarından doğrulandı; tarihî hakedişte dondurulmuş bilgi değildir. Kayıtlı hakediş miktarı, net tutar, KDV ve genel toplam değiştirilmedi.'});
 for(const warning of warnings)sections.push({layout:'notice',text:warning});
 return {pairs,sections,units,knownTon,estimatedTon,missingTon,uncertainTon,missingPrices,missingTotals};
}
