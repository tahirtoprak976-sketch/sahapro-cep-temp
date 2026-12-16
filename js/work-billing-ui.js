import {esc,fmtTL,fmtNum,trDate,notice,toast,appbar} from './ui.js';
import {isActive,calcHakedisLine,toKurus,fromKurus} from './core.js';
import {billingSource,billingStamp,billingPreview,billingCandidates,linkExistingBillingPlan} from './work-billing-core.js';
import {isBillingOnly} from './work-role.js';
import {saveWorkBilling} from './work-billing-db.js';
import {isSessionUnlocked,reauth} from './security.js';
import {startActivity} from './update-safety.js';
const stores=['work_records','customers','sites','vehicles','hakedis','slips','cash_records','dump_entries','payables','cost_allocations','expense_records','maintenance_records','fuel_records'];
const read=async db=>Object.fromEntries(await Promise.all(stores.map(async s=>[s,await db.getAll(s)])));
const canWrite=host=>host.isConnected&&document.visibilityState==='visible'&&localStorage.getItem('sp_driver')!=='1'&&isSessionUnlocked()&&!document.querySelector('#lock-root');
const tariff=form=>{const mode=form.elements.mode.value,raw=form.elements.rate.value,price=form.elements.price.value;
 if(!['included','excluded'].includes(mode)||!raw.trim()||!price.trim())throw Error('Birim bedel, KDV oranı ve dahil/hariç durumunu doldurun.');
 return {unit_price:price,kdv_rate:raw,kdv_included:mode==='included'};};
const tariffHTML=`<label class="field">Birim bedel (TL)<input name="price" type="number" min="0" step="0.01" required></label><label class="field">KDV oranı (%)<input name="rate" type="number" min="0" max="100" step="any" required></label><label class="field">KDV durumu<select name="mode" required><option value="">Seçin</option><option value="excluded">KDV hariç</option><option value="included">KDV dahil</option></select></label>`;
const amounts=line=>`Net <b>${esc(fmtTL(line.amount))} TL</b> · KDV ${esc(fmtTL(line.kdv))} TL · Toplam <b>${esc(fmtTL(line.total))} TL</b>`;
export async function mountWorkBilling(ctx,host,sourceId){
 const data=await read(ctx.db);let parent;try{parent=billingSource(data,sourceId);}catch{return;}
 const linked=data.work_records.filter(w=>isActive(w)&&isBillingOnly(w)&&w.physical_work_id===sourceId);
 const names=id=>data.customers.find(c=>c.id===id)?.name||'Müşteri arşivde';
 const candidates=billingCandidates(data,sourceId);
 const customers=data.customers.filter(c=>isActive(c)&&c.active!==false&&!c.internal&&c.id!==parent.customer_id);
 host.innerHTML=`<section class="card" data-work-billing><h2>Bu taşımanın müşteri bedelleri</h2><p>Fiziksel taşıma: <b>${esc(fmtNum(parent.quantity))} ${esc(parent.unit)}</b>. Ek bedeller sefer sayısını, yakıtı ve döküm maliyetini artırmaz; her müşterinin hakedişi ayrıdır.</p>${linked.map(r=>`<p><a href="#/isler/${esc(r.id)}">${esc(names(r.customer_id))} · ${esc(fmtTL(r.price_snapshot?.total))} TL</a> · ek müşteri bedeli</p>`).join('')}
 <details data-billing-new><summary>Başka müşteriden alınacak bedel ekle</summary><form data-billing-form><label class="field">Müşteri<select name="customer" required><option value="">Seçin</option>${customers.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label><label class="field">Müşterinin şantiyesi<select name="site"><option value="">Şantiye seçilmedi</option></select></label>${tariffHTML}<label class="field">Açıklama<input name="description" maxlength="2000" value="Aynı taşımanın ek müşteri bedeli"></label><button class="btn" type="button" data-preview>Önizle</button><div data-preview-result></div><label class="check"><input type="checkbox" name="confirmed"> Müşteri bedelini kontrol ettim; yeni fiziksel sefer değildir.</label><button class="btn primary" type="submit" disabled>Ek müşteri bedelini kaydet</button><p role="status" data-error></p></form></details>
 <details data-billing-existing><summary>Önceden ayrı yazılmış kaydı bu taşımaya bağla</summary><p>Yeni bedel veya iş oluşturmaz. Mevcut kimlik ve tutar korunur. Yalnız aynı fiziksel taşıma olduğunu doğruladığınız kaydı seçin.</p><form data-existing-form><label class="field">Mevcut müşteri kaydı<select name="existing" required><option value="">Seçin</option>${candidates.map(({record:r,blocked})=>`<option value="${esc(r.id)}" ${blocked?'disabled':''}>${esc(names(r.customer_id))} · ${esc(trDate(r.date))} · ${esc(fmtNum(r.quantity))} ${esc(r.unit)} · ${esc(r.description||'')} ${blocked?' — '+esc(blocked):''}</option>`).join('')}</select></label><button class="btn" type="button" data-preview>Bağlantıyı önizle</button><div data-preview-result></div><label class="check"><input type="checkbox" name="confirmed"> Bu kayıt aynı fiziksel taşımadır; mevcut bedeli ikinci kez yazmıyorum.</label><button class="btn primary" type="submit" disabled>Mevcut kaydı bağla</button><p role="status" data-error></p></form></details></section>`;
 const sourceStamp=billingStamp(parent);
 for(const form of host.querySelectorAll('form')){
  let prepared=null,busy=false;
  const error=form.querySelector('[data-error]'),preview=form.querySelector('[data-preview-result]'),save=form.querySelector('[type=submit]');
  const reset=()=>{prepared=null;preview.innerHTML='';form.elements.confirmed.checked=false;save.disabled=true;};
  form.addEventListener('input',e=>{if(e.target.name==='confirmed'){save.disabled=!prepared||!e.target.checked;return;}reset();});
  form.addEventListener('change',e=>{if(e.target.name==='confirmed'){save.disabled=!prepared||!e.target.checked;return;}reset();if(e.target.name==='customer'){
   form.elements.site.innerHTML='<option value="">Şantiye seçilmedi</option>'+data.sites.filter(s=>isActive(s)&&s.active!==false&&s.customer_id===form.elements.customer.value).map(s=>`<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
  }});
  form.querySelector('[data-preview]').addEventListener('click',async()=>{
   if(!form.reportValidity()||busy)return;reset();error.textContent='';try{
    const fresh=await read(ctx.db),fields={physical_work_id:sourceId,source_stamp:sourceStamp};let line;
    if(form.hasAttribute('data-existing-form')){const old=fresh.work_records.find(r=>r.id===form.elements.existing.value);if(!old)throw Error('Mevcut kayıt bulunamadı.');Object.assign(fields,{existing_work_id:old.id,existing_stamp:billingStamp(old)});const result=linkExistingBillingPlan(fresh,fields);line=calcHakedisLine({quantity:result.record.quantity,...result.record.price_snapshot});
    }else{Object.assign(fields,{customer_id:form.elements.customer.value,site_id:form.elements.site.value,description:form.elements.description.value,...tariff(form)});line=billingPreview(fresh,fields).line;}
    prepared=fields;preview.innerHTML=`<p>${amounts(line)}</p><p><b>Fiziksel toplam değişmez: ${esc(fmtNum(parent.quantity))} ${esc(parent.unit)}.</b> Müşteri hakedişi ayrı izlenir; tahsilat oluşturulmaz.</p>`;
   }catch(e){error.textContent=e.message;}
  });
  form.addEventListener('submit',async e=>{e.preventDefault();if(busy||!prepared||!form.elements.confirmed.checked)return;if(!await reauth('Ek müşteri bedelini kaydet'))return;busy=true;save.disabled=true;const release=startActivity('work-billing');try{
   await saveWorkBilling(prepared,{localApproval:true,canWrite:()=>canWrite(host)});toast(prepared.existing_work_id?'Mevcut kayıt bağlandı; tutarı korundu':'Ek müşteri bedeli kaydedildi','ok');ctx.reload();
  }catch(err){error.textContent=err.message;}finally{release();busy=false;save.disabled=!prepared||!form.elements.confirmed.checked;}});
 }
}
export async function billingPriceScreen(ctx,work){
 const {root,db}=ctx;const data=await read(db);if(work.price_snapshot?.locked||data.hakedis.some(h=>isActive(h)&&h.status!=='İptal'&&(h.items||[]).some(i=>i.work_record_id===work.id))){root.innerHTML=appbar('Ek müşteri bedeli','Hakediş bağlı kayıt',{back:'#/isler/'+work.id})+notice('info','Bu bedel hakedişe bağlı; mevcut fiyat ve kayıt korundu. Değişiklik için ilgili hakedişi inceleyin.');return;}const source=data.work_records.find(w=>w.id===work.physical_work_id);
 root.innerHTML=appbar('Ek müşteri bedeli','Fiziksel sefer bilgileri değişmez',{back:'#/isler/'+work.id})+`<section class="card"><p>${esc(source?trDate(source.date):'Kaynak eksik')} · ${esc(fmtNum(work.quantity))} ${esc(work.unit)} karşılığı bedel</p><form data-billing-price>${tariffHTML}<button class="btn" type="button" data-preview>Önizle</button><div data-preview-result></div><label class="check"><input name="confirmed" type="checkbox"> Yalnız müşteri bedelini değiştirmeyi onaylıyorum.</label><button class="btn primary" type="submit" disabled>Bedeli kaydet</button><p role="status" data-error></p></form></section>`;
 const form=root.querySelector('form');form.elements.price.value=work.price_snapshot?.unit_price??'';form.elements.rate.value=work.price_snapshot?.kdv_rate??'';form.elements.mode.value=typeof work.price_snapshot?.kdv_included==='boolean'?(work.price_snapshot.kdv_included?'included':'excluded'):'';
 let prepared=null,busy=false;const save=form.querySelector('[type=submit]'),error=form.querySelector('[data-error]');
 const reset=()=>{prepared=null;form.elements.confirmed.checked=false;save.disabled=true;form.querySelector('[data-preview-result]').innerHTML='';};
 form.addEventListener('input',e=>{if(e.target.name==='confirmed')save.disabled=!prepared||!e.target.checked;else reset();});form.addEventListener('change',e=>{if(e.target.name==='confirmed')save.disabled=!prepared||!e.target.checked;else reset();});
 form.querySelector('[data-preview]').addEventListener('click',()=>{if(!form.reportValidity())return;try{const f=tariff(form),p=billingPreview(data,{physical_work_id:work.physical_work_id,source_stamp:billingStamp(source),customer_id:work.customer_id,site_id:work.site_id,...f});prepared={...work.price_snapshot,unit_price:p.unit_price,kdv_rate:p.kdv_rate,kdv_included:p.kdv_included,amount:fromKurus(toKurus(p.unit_price)*p.parent.quantity),kdv:p.line.kdv,total:p.line.total,snapshot_at:new Date().toISOString()};form.querySelector('[data-preview-result]').innerHTML=amounts(p.line);}catch(e){error.textContent=e.message;}});
 form.addEventListener('submit',async e=>{e.preventDefault();if(busy||!prepared||!form.elements.confirmed.checked||!canWrite(root))return;if(!await reauth('Ek müşteri bedelini değiştir')||!canWrite(root)||!prepared||!form.elements.confirmed.checked)return;busy=true;try{await db.saveExisting('work_records',work,{price_snapshot:prepared},'Ek müşteri bedeli açık onayla değiştirildi');toast('Bedel kaydedildi','ok');ctx.reload();}catch(err){error.textContent=err.message;}finally{busy=false;}});
}
