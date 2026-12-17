// Only typed, reviewed values may cross from the field feed into SOLO.
import {canonicalVehicleType} from './vehicle-type-core.js';
import {WORK_TYPES,WORK_UNITS,TRUCK_TYPES,EXPENSE_CATEGORIES,priceVehicleContext,todayStr,stableStringify} from './core.js';
import {priceSnapshot} from './business.js';
import {priceDecision} from './price-decision.js';
import {applyFuelPay,fuelRulesOf} from './assistant-rules.js';
import {applyYard} from './yard-core.js';
import {jobFor,applyJob} from './job-core.js';
import {prepareLeave,effectiveLeave} from './personnel-legal/workflow.js';
import {dayTypeEvidence,legalDate,newLeaveDraft,newAttendanceDraft,validateAttendance} from './personnel-legal/core.js';
import {legalCalendar} from './personnel-legal/calendar.js';

export const titles={work:'İş',cash:'Nakit tahsilat',fuel:'Mazot',expense:'Masraf',fault:'Arıza',receipt:'Fiş / fotoğraf',time:'Puantaj',leave:'İzin',advance:'Avans'};
export const stores={work:'work_records',cash:'cash_records',fuel:'fuel_records',expense:'expense_records',fault:'maintenance_records',time:'puantaj_kayitlari',leave:'izin_kayitlari',advance:'payroll_entries'};
export const files={work_records:'work',fuel_records:'fuel',expense_records:'expense',maintenance_records:'maintenance'};
export const leaveKinds={annual:'yillik',personal:'mazeret',unpaid:'ucretsiz',other:'diger'};
export const money=x=>Number(x).toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2})+' TL';
export const active=r=>r&&!r.deleted_at&&r.active!==false&&r.status!=='İptal';
export const sourceKey=r=>'field173:'+r.group+':'+r.id;
export const norm=s=>String(s||'').normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('tr-TR');
export const fresh=(d,store,id)=>d[store]?.find(r=>r.id===id&&active(r));
export function single(rows,name,labels=r=>[r.name]){
 const hits=rows.filter(r=>active(r)&&norm(name)&&labels(r).some(n=>norm(n)===norm(name)));
 return hits.length===1?hits[0].id:'';
}
export function items(d){
 if(d?.manager!==true)throw Error('Yönetici cihaz koduyla Ekip ekranında oturum açın.');
 const merged=[];
 function add(r,group,kind,extra={}){
  const link=d.links.find(l=>l.kind===group&&l.id===r.id);
  merged.push({...r,...extra,kind,group,done:!!link?.done,held:!!link&&!link.done});
 }
 for(const r of d.reports){
  const task=d.tasks.find(t=>t.id===r.task),site=d.directory.sites.find(x=>x.id===d.siteKeys[r.task]);
  const customer=d.directory.customers.find(c=>c.id===site?.party);
  const rev=r.revision-(r.state==='pending'?0:1);
  const slips=(d.slips||[]).filter(x=>x.slip===r.id&&x.rev===rev);
  add(r,'work','work',{slips,customer:r.resolution?.customerLabel||r.proposal?.customer||customer?.label,
   site:r.resolution?.siteLabel||r.proposal?.site||task?.site,activity:r.proposal?.activity||task?.activity});
 }
 for(const r of d.cash){
  const work=r.report_id&&merged.find(x=>x.group==='work'&&x.id===r.report_id);
  add(r,'cash','cash',{customer:work?.customer||r.payer,workDone:!!work?.done,
   linkedJob:work?[work.customer,work.site,work.vehicle,work.quantity+' '+work.unit].filter(Boolean).join(' · '):''});
 }
 for(const r of [...d.requests,...d.archive])add(r,'request',r.kind);
 return merged.sort((a,b)=>b.day.localeCompare(a.day));
}
export const paymentLabels={own:'Personel Ödedi',cash:'Nakit',card:'Kart',credit:'Veresiye'};
function serviceInfo(x){
 return [({fault:'Arıza',drop:'Servise bırakıldı',quote:'Teklif',done:'İşlem yapıldı'})[x.stage],x.shop,x.action,x.position,x.count&&x.count+' adet',x.meter,x.condition,
   x.related&&'Bağlantı '+x.related.slice(0,8),x.stage==='quote'&&x.kurus&&'Teklif '+money(x.kurus/100)].filter(Boolean).join(' · ');
}
export function comparable(d,r,kurus){
 if(r.kind!=='expense'||!kurus)return [];
 return ['expense_records','payables','maintenance_records'].flatMap(store=>(d[store]||[])
   .filter(a=>active(a)&&a.date===r.day&&Math.round(Number(a.amount??a.gross_total??a.cost)*100)===kurus)
   .map(a=>({store,id:a.id,vehicle:a.vehicle_id,person:a.personnel_id,description:a.description,category:a.category||a.cost_category||a.maint_type})));
}
export function describe(r){
 const d=r.details||{};
 switch(r.kind){
  case 'work':return [r.customer,r.site,r.vehicle,r.activity,r.quantity+' '+r.unit,r.slips?.length&&r.slips.length+' imzalı fiş'].filter(Boolean).join(' · ');
  case 'cash':return [r.payer,money(r.kurus/100),r.custody==='reported'?'Teslim bildirildi · kasa teyidi gerekli':'Personelde',r.linkedJob].filter(Boolean).join(' · ');
  case 'fuel':return r.vehicle+' · '+(d.ml/1000).toLocaleString('tr-TR')+' L · '+(d.source==='depot'?'Depodan':'İstasyondan');
  case 'fault':return [r.vehicle,serviceInfo(d),d.urgent&&'Acil','Ref '+r.id.slice(0,8)].filter(Boolean).join(' · ');
  case 'expense':return [r.vehicle,serviceInfo(d),d.kurus?money(d.kurus/100):'Tutar bekleniyor',paymentLabels[d.payer]||'Ödeyen belirsiz'].filter(Boolean).join(' · ');
  case 'time':return d.start+' – '+d.end+' · '+d.rest+' dk mola';
  case 'leave':return ({annual:'Yıllık',personal:'Mazeret',unpaid:'Ücretsiz',other:'Diğer'})[d.category]+' · '+d.start+' – '+d.end;
  case 'receipt':return 'Görseli bir kayda bağla';
  default:return money(d.kurus/100);
 }
}
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
function required(d,store,id,msg){
 const item=fresh(d,store,id);check(item,msg);return item;
}
export const workSources=['vehicles','personnel','customers','sites','price_book','quarries','dump_sites'];
export function craneJob(work,vehicle){
 return work.work_type==='Vinç Çalışması'||canonicalVehicleType(vehicle?.type)==='Vinç';
}
export function fieldRates(d,work,vehicle){
 // A general haulage rate is not evidence of a crane rate.
 const scoped=craneJob(work,vehicle)&&['Sefer','Adet'].includes(work.unit);
 return d.price_book.filter(p=>active(p)&&(!scoped||p.vehicle_id||p.vehicle_type||p.work_type==='Vinç Çalışması'));
}
export function fuelDecisionNeeded(work,vehicle){
 return craneJob(work,vehicle)||(work.unit==='Sefer'&&!TRUCK_TYPES.includes(work.work_type)&&work.work_type!=='Lowbed Nakliye');
}
export function workPlan(d,r,v){
 const vehicle=required(d,'vehicles',v.vehicle,'Araç seçin.');
 const customer=required(d,'customers',v.customer,'Müşteri seçin.');
 const site=required(d,'sites',v.site,'İşin yapıldığı şantiyeyi seçin.');
 check(site.customer_id===customer.id,'Şantiye bu müşteriye ait değil.');
 check(WORK_TYPES.includes(v.type),'İş türünü doğrulayın.');
 check(WORK_UNITS.includes(r.unit)&&Number.isFinite(r.quantity)&&r.quantity>0&&r.quantity<=99999&&
   Number(r.quantity.toFixed(3))===r.quantity&&(!['Sefer','Adet'].includes(r.unit)||Number.isInteger(r.quantity))&&
   (r.unit!=='Saat'||r.quantity<=24)&&(r.unit!=='Yevmiye'||r.quantity<=1),'İş miktarını kontrol edin.');
 const dump=v.dump?required(d,'dump_sites',v.dump,'Döküm yerini kontrol edin.'):null;
 const f={date:r.day,customer_id:customer.id,site_id:site.id,vehicle_id:vehicle.id,personnel_id:v.person,
   vehicle_type:vehicle.type||null,contractor_id:vehicle.contractor_id||null,work_type:v.type,quantity:r.quantity,unit:r.unit,
   internal_note:[r.activity,r.note].filter(Boolean).join(' · '),description:'',customer_note:'',material:v.material||'',
   dump_site_id:dump?.id||null,dump_area:dump?.name||'',price_snapshot:null};
 const job=jobFor(d,f),ctx=priceVehicleContext(f,vehicle);
 const explain=[];
 const prices=fieldRates(d,f,vehicle);
 const choice=priceDecision(prices,ctx);
 if(job?.site)check(['extra','included'].includes(v.scope),'Sözleşme kapsamında mı, ek iş mi seçin.');
 const scopeExtra=v.scope==='extra';
 let fuel=applyFuelPay(d,f,[v.material,dump?.name].filter(Boolean).join(' '));
 if(fuel.customer_fuel_allowance_l&&fuelDecisionNeeded(f,vehicle)){
   check(['apply','skip'].includes(v.fuelScope),'Bu işte '+fuel.customer_fuel_allowance_l+' L mazot anlaşması geçerli mi?');
   if(v.fuelScope==='skip'){fuel={...f};explain.push('Mazot anlaşması bu işe uygulanmadı.');}
 }
 const fuelOnly=fuel.price_snapshot?.price_source==='Mazot karşılığı';
 if(!fuelOnly&&(!job?.site||scopeExtra)){
   if(choice.ambiguous)check(choice.candidates.some(c=>c.id===v.rate),'Çakışan fiyat kurallarından birini seçin.');
   const entries=choice.ambiguous?prices.filter(p=>p.id===v.rate):prices;
   const rate=choice.ambiguous?entries[0]:choice.rule;
   if(rate){
    const valid=x=>x!=null&&String(x).trim()!==''&&Number.isFinite(Number(x))&&Number(x)>=0;
    const crane=rate.formula==='CRANE_FIRST_HOUR';
    check(crane?(valid(rate.first_hour_price??d.crane.first)&&valid(rate.next_hour_price??d.crane.next)):valid(rate.price),'Fiyat tarifesi eksik. Önce fiyat listesini kontrol edin.');
    const snap=priceSnapshot(ctx,entries,d.crane);
    check(snap&&Number.isFinite(snap.amount),'Birim fiyat doğrulanamadı.');
    if(!valid(rate.kdv_rate))snap.kdv_rate=null;
    fuel.price_snapshot=snap;
   }
 }
 Object.assign(f,fuel,applyYard(d,fuel));
 if(job?.site){
   check(!fuelOnly,'Sözleşme ve yalnız mazot kuralları çakışıyor. Anlaşmayı inceleyin.');
   Object.assign(f,applyJob(d,f,{extra:scopeExtra}));
 }
 const snap=f.price_snapshot;
 if(snap)check(Number.isFinite(snap.amount)&&snap.amount>=0,'Geçersiz fiyat.');
 if(!snap)explain.push('Fiyat bulunamadı. Tutar boş kalacak, iş fiyatsız listesine girecek.');
 else explain.push(snap.price_source+' · '+(snap.formula?'Tarifeli':money(snap.unit_price)+' × '+r.quantity)+' · '+money(snap.amount)+(snap.kdv_included?' (KDV dahil)':''));
 if(f.customer_fuel_allowance_l)explain.push('Mazot hakkı '+f.customer_fuel_allowance_l+' L. Teslimat oluşmaz.');
 else if(v.fuelScope!=='skip'&&fuelRulesOf(customer).length)explain.push('Mazot kuralı eşleşmedi. Bu işte litre hakkı oluşmayacak.');
 return {fields:f,summary:explain.join(' '),unpriced:!snap};
}
export function build(d,r,v){
 check(r&&!r.done&&['pending','accepted'].includes(r.state),'Bildirim işlenemez.');
 check(legalDate(r.day)<=todayStr(),'Gelecek tarihli bildirim işlenemez.');
 const type=r.kind,x=r.details||{},base={date:r.day,personnel_id:v.person};
 if(type==='cash'&&r.report_id)check(r.workDone,'Önce bağlı işi SOLO’ya aktarın. İş reddedildiyse tahsilatı ayrıca inceleyin.');
 const person=required(d,'personnel',v.person,'Personeli eşleştirin.');
 const result=(fields,summary,extra={})=>{
  // Check the existing labour rules before the remote decision and again in the write transaction.
  if(type==='leave')prepareLeave(d,newLeaveDraft(fields,{id:sourceKey(r),now:new Date().toISOString()}),{mode:'draft',today:todayStr()});
  if(type==='time'){
    const info=validateAttendance(newAttendanceDraft(fields,{id:sourceKey(r)}),{leaves:d.izin_kayitlari.filter(effectiveLeave),
      legacyEvents:d.personnel_events,existing:d.puantaj_kayitlari,personnel:d.personnel,calendar:legalCalendar,today:todayStr(),breakConfirmed:true});
    const warnings={BREAK_SHORT:'Mola kısa.',DAILY_11_HOURS:'Günlük 11 saat aşıldı.',AGE_UNKNOWN:'Yaş doğrulanamadı.',
      YOUNG_WORKER_REVIEW:'Genç çalışan koşullarını inceleyin.',HALF_HOLIDAY_REVIEW:'Yarım gün tatili kontrol edin.',REST_HOLIDAY_REVIEW:'Hafta ve resmî tatil çakışıyor.'};
    summary+=' '+info.fiiliCalismaSaati.toLocaleString('tr-TR')+' saat. '+info.warnings.map(w=>warnings[w]||'Puantaj uyarısını inceleyin.').join(' ');
  }
  return {store:stores[type],fields,summary,...extra};
 };
 if(type==='work')return {store:stores.work,...workPlan(d,r,v)};
 if(['fuel','fault'].includes(type))base.vehicle_id=required(d,'vehicles',v.vehicle,'Araç seçin.').id;
 if(type==='expense'&&(x.vehicle||v.vehicle))base.vehicle_id=required(d,'vehicles',v.vehicle,'Aracı eşleştirin.').id;
 const kurus=type==='cash'?r.kurus:type==='expense'&&x.kurus==null&&/^\d{1,9}([,.]\d{1,2})?$/.test(v.actual||'')?Math.round(Number(v.actual.replace(',','.'))*100):x.kurus;
 if(['cash','expense','advance'].includes(type))check(Number.isSafeInteger(kurus)&&kurus>0,'Tutar doğrulanamadı.');
 const amount=kurus/100;
 switch(type){
 case 'cash': {
  const reported=r.custody==='reported';
  if(r.report_id){
   const w=fresh(d,'work_records',d.linkedWorkId);
   check(w&&w.date===r.day&&w.customer_id===v.customer&&w.personnel_id===v.person,
     'Bağlı işin müşterisi ve personeli ile eşleşmeli. İşi aktardığınız cihazı kullanın.');
   check(['worker','reported'].includes(r.custody),'Nakit teslim bildirimini kontrol edin.');
  }else check(!r.custody,'Bağlı iş bulunamadı.');
  required(d,'customers',v.customer,'Borcu azalacak müşteriyi seçin.');
  return result({...base,customer_id:v.customer,amount,request_id:sourceKey(r),cash_type:'Müşteriden Para Alındı',payment_method:'Nakit',cash_status:reported?'TESLIM_BILDIRILDI':'PERSONELDE',description:''},
   'Cari alacak '+money(amount)+' azalır. '+(reported?'Teslim bildirildi. Parayı alınca Finans üzerinden Kasaya Teslim adımını onaylayın.':'Nakit '+person.name+' üzerinde kalır. Kasa teslimi oluşmaz.'),
   r.report_id?{linkedWorkId:d.linkedWorkId}:{});
 }
 case 'fuel':
  check(Number.isSafeInteger(x.ml)&&x.ml>0&&['depot','station'].includes(x.source),'Litre ve kaynağı doğrulayın.');
  return result({...base,liters:x.ml/1000,fuel_source:x.source==='depot'?'Depo Tankı':'Akaryakıt İstasyonu',unit_price:null,total:null,description:r.note,receipt:r.photo?'Evet':'Hayır'},
   x.source==='depot'?'Depodan '+x.ml/1000+' L düşülecek.':'İstasyon alımı. Tutar bilinmediğinden tahmin yapılmaz.');
 case 'expense': {
  check(EXPENSE_CATEGORIES.includes(v.category)&&Object.values(paymentLabels).includes(v.method),'Masraf kategorisini ve ödeme durumunu doğrulayın.');
  check(!paymentLabels[x.payer]||paymentLabels[x.payer]===v.method,'Ödeyen bildirimle uyuşmuyor. Personelle kontrol edin.');
  const similar=comparable(d,r,kurus),reason=v.reason?.trim()||'';
  if(similar.length)check(reason.length>=8,'Aynı tutarda kayıt var. Belgeleri karşılaştırın ve ayrı işlem gerekçesini yazın.');
  const description=[serviceInfo(x),r.note,similar.length&&'Ayrı işlem • '+reason].filter(Boolean).join(' · ');
  const preview={similar,reason};
  if(v.method==='Veresiye'){
   const supplier=required(d,'suppliers',v.supplier,'Veresiye için kayıtlı ustayı seçin.');
   return result({...base,category:v.category,amount,description,party_id:supplier.id},
     supplier.name+' • '+money(amount)+' veresiye alış. Kasa çıkışı ve ikinci gider oluşmaz.',{...preview,store:'payables'});
  }
  return result({...base,category:v.category,amount,description,payment_method:v.method,receipt:r.photo?'Evet':'Hayır',kdv_rate:null,
   reimbursement_status:v.method==='Personel Ödedi'?'Bekliyor':null},money(amount)+' · '+v.method+' · '+(v.method==='Personel Ödedi'?'Masraf iadesi bekleyecek. Ödeme yapılmaz.':'Gider kaydı oluşturulacak.'),preview);
 }
 case 'advance':
  check(['Banka','Nakit'].includes(v.method)&&legalDate(v.paid)>=r.day&&v.paid<=todayStr(),'Gerçek ödeme tarihi ve yöntemini doğrulayın.');
  if(v.method==='Banka')required(d,'bank_accounts',v.bank,'Banka hesabı seçin.');
  return result({...base,amount,date:v.paid,period:v.paid.slice(0,7),kind:'Avans',method:v.method,bank_account_id:v.method==='Banka'?v.bank:null,note:'Personel avansı'},
    'Yalnız zaten ödediğiniz avansı kaydedin. '+money(amount)+' ücret defterine ve '+(v.method==='Banka'?'bankaya':'kasaya')+' işlenecek.');
 case 'fault': {
  const status=x.stage==='drop'||x.condition==='Serviste'?'Serviste':'Açık';
  const maint_type=x.action==='Lastik'?'Lastik':x.action==='Bakım / Onarım'?'Bakım':'Arıza';
  const description=[serviceInfo(x),r.note,'Ref '+r.id.slice(0,8)].filter(Boolean).join(' · ');
  return result({...base,description,service_company:x.shop||'',severity:x.urgent||x.condition==='Kullanma'?'Kritik':'Normal',
   maint_type,status,cost_mode:'tracking',cost:null},maint_type+' • '+status+' • Yalnız takip. Gider yazılmaz.');
 }
 case 'receipt': {
   check(Object.hasOwn(files,v.target),'Fotoğrafın ekleneceği kayıt türünü seçin.');
   const dest=required(d,v.target,v.record,'Hedef kaydı doğrulayın.');
   check(dest.date===r.day&&(!dest.personnel_id||dest.personnel_id===v.person),'Tarih veya personel uyuşmuyor.');
   return result({},'Fotoğraf yalnız seçtiğiniz kayda eklenecek.',{store:v.target,dest:dest.id,stamp:stableStringify(dest)});
 }
 case 'time': {
   const day=dayTypeEvidence(r.day,person,{calendar:legalCalendar});
   check(day.calendarKnown,'Bu yıl için çalışma takvimi doğrulanamadı.');
   return result({personelId:v.person,tarih:r.day,makinePlakaId:null,baslangicSaati:x.start,bitisSaati:x.end,araDinlenmeDakika:x.rest,gunTipi:day.type,molaDogrulandi:true},
    'Fiilî puantaj · '+({normal:'normal gün',ubgt:'resmî tatil',hafta_tatili:'hafta tatili'})[day.type]+'. Makine saati ve maaş değişmez.');
 }
 case 'leave':
  check(Object.hasOwn(leaveKinds,x.category)&&legalDate(v.back)>x.end,'İşe dönüş gününü doğrulayın.');
  return result({personelId:v.person,baslangicTarihi:x.start,bitisTarihi:x.end,izinTuru:leaveKinds[x.category],isbasiTarihi:v.back,izinHakYili:v.year||null},'İzin taslağı oluşturulur. Kesin onaya kadar bakiyeden düşülmez.');
 default:throw Error('Desteklenmeyen bildirim.');
 }
}
export const fingerprint=p=>stableStringify(JSON.parse(JSON.stringify(p,(k,v)=>k==='snapshot_at'?undefined:v)));
