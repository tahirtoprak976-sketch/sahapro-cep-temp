import {appbar,esc,qs,qsa,fmtTL,trDate,todayStr,confirmDialog} from './ui.js';
import {WORK_UNITS,isActive,uuid} from './core.js';
import {bulkPricePreview,selectedBulkPrices,bulkVehicleUnits} from './bulk-pricing-core.js';
import {applyBulkPrices} from './bulk-pricing-db.js';
export async function screen(ctx){
 const {root,db}=ctx,d=await db.dumpAll(),customers=(d.customers||[]).filter(c=>isActive(c)&&!c.internal),sites=(d.sites||[]).filter(isActive),vehicles=(d.vehicles||[]).filter(v=>isActive(v)&&v.active!==false).sort((a,b)=>String(a.name).localeCompare(String(b.name),'tr')),today=todayStr();
 const option=(value,label)=>`<option value="${esc(value)}">${esc(label)}</option>`;
 const select=(name,label,options)=>`<label class="field" ${["customer_id","site_id","vehicle_id"].includes(name)?'style="grid-column:1 / -1"':''}>${label}<select name="${name}">${options}</select></label>`;
 root.innerHTML=appbar('Toplu Fiyatlandırma','Fiyatsız işleri seç · tutarı gör · onayla')+`<section class="card" style="margin-top:12px"><h2>Fiyat uygulama kapsamı</h2><p class="small muted">Seçtiğiniz araç / makinenin aynı birimdeki işlerine, iş türü seçmeden fiyat uygulayın. Genel kapsam özel anlaşmaları değiştirmez. Hakediş, mevcut fiyat ve sözleşme / mazot hesapları korunur.</p>
 <form data-bulk-price-form><div class="formgrid2">
 ${select('customer_id','Müşteri',option('','Genel · tüm müşteriler')+customers.map(c=>option(c.id,c.name)).join(''))}
 ${select('site_id','Şantiye',option('','Tüm uygun şantiyeler'))}
 ${select('vehicle_id','Araç / makine',option('','Araç seçin')+vehicles.map(v=>option(v.id,v.name+(v.plate?' · '+v.plate:''))).join(''))}
 ${select('unit','Birim',option('','Seçin')+WORK_UNITS.map(t=>option(t,t)).join(''))}
 <p class="small muted" data-bulk-unit-help style="grid-column:1 / -1"></p>
 <label class="field">Başlangıç<input name="from" type="date" value="${today.slice(0,7)}-01" required></label>
 <label class="field">Bitiş<input name="to" type="date" value="${today}" required></label>
 <label class="field">Birim fiyat (₺)<input name="price" type="number" min="0" step="0.01" placeholder="Fiyatı yazın" required></label>
 <label class="field">KDV oranı (%)<input name="kdv_rate" type="number" min="0" max="100" step="any" placeholder="Oranı yazın" required></label>
 ${select('kdv_included','Fiyat temeli',option('','Seçin')+option('0','KDV hariç')+option('1','KDV dahil'))}
 </div><p class="small muted">0 TL yalnız açıkça yazılırsa bedelsizdir. KDV cariye otomatik eklenmez; mevcut hakediş politikası geçerlidir.</p><button class="btn primary" type="submit">İşleri ve tutarı önizle</button></form>
 <p><a href="#/fiyat">Gelecek işler için fiyat tarifesi tanımla</a></p></section><div data-bulk-error role="alert"></div><div data-bulk-preview></div>`;
 const form=qs('[data-bulk-price-form]',root),output=qs('[data-bulk-preview]',root),error=qs('[data-bulk-error]',root);
 let preview=null,busy=false,key=uuid(),epoch=0;
 const read=()=>{const f=Object.fromEntries(new FormData(form));return {...f,kdv_included:f.kdv_included==='1'?true:f.kdv_included==='0'?false:null};};
 const invalidate=()=>{epoch++;preview=null;output.innerHTML='';error.textContent='';key=uuid();};
 form.addEventListener('input',invalidate);form.addEventListener('change',invalidate);
 const customer=qs('[name=customer_id]',form),site=qs('[name=site_id]',form);
 const updateSites=()=>{const previous=site.value;site.innerHTML=option('','Tüm uygun şantiyeler')+sites.filter(s=>s.customer_id===customer.value).map(s=>option(s.id,s.name)).join('');if([...site.options].some(o=>o.value===previous))site.value=previous;site.disabled=!customer.value;};
 updateSites();if(ctx.query?.customer_id&&customers.some(c=>c.id===ctx.query.customer_id)){customer.value=ctx.query.customer_id;updateSites();if(sites.some(s=>s.id===ctx.query.site_id&&s.customer_id===customer.value))site.value=ctx.query.site_id;}
 customer.addEventListener('change',updateSites);
 const vehicle=qs('[name=vehicle_id]',form),unit=qs('[name=unit]',form),unitHelp=qs('[data-bulk-unit-help]',form);
 const updateUnits=()=>{
  const units=bulkVehicleUnits(d,vehicle.value);unit.disabled=!vehicle.value;unit.value=vehicle.value&&units.length===1?units[0]:'';
  unitHelp.textContent=!vehicle.value?'Önce kayıtlı araç / makineyi seçin.':units.length===1?'Bu aracın kayıtlarında tek birim: '+units[0]+'. Gerekirse farklı birim seçebilirsiniz.':units.length?'Bu araçta kullanılan birimler: '+units.join(', ')+'. Fiyatlandıracağınız birimi seçin.':'Bu araç için kayıtlı birim bulunamadı. Birimi siz seçin.';
 };
 updateUnits();vehicle.addEventListener('change',updateUnits);
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(busy)return;const turn=++epoch;busy=true;error.textContent='';
  try{
   const scope=read(),fresh=await db.dumpAll();if(!form.isConnected||epoch!==turn)return;preview=bulkPricePreview(fresh,scope);key=uuid();
   output.innerHTML=`<section class="card"><h2>İş bazında önizleme</h2><p>${preview.rows.length} iş bulundu · ${preview.rows.filter(r=>!r.reason).length} uygun · ${preview.rows.filter(r=>r.reason).length} korunuyor</p><label class="small"><input type="checkbox" data-bulk-all> Uygunların tümünü seç (en fazla 500)</label><div style="margin:12px 0">${preview.rows.map(r=>`<label class="card" style="display:block;overflow-wrap:anywhere"><div class="row"><input type="checkbox" data-bulk-id="${esc(r.work.id)}" ${r.reason?'disabled':''}><strong>${esc(r.customer)}</strong></div><div class="small">${esc(trDate(r.work.date))} · ${esc(r.vehicle)} · ${esc(r.work.work_type||'İş')} · ${esc(r.work.quantity)} ${esc(r.work.unit)}</div><div class="small">${r.reason?esc(r.reason):`Fiyatsız → ${fmtTL(preview.scope.price)} ₺ / ${esc(r.work.unit)} · İş tutarı ${fmtTL(r.snapshot.amount)} ₺ (${preview.scope.kdv_included?'KDV dahil':'KDV hariç'}) · Cari ana para +${fmtTL(r.principal)} ₺`}</div></label>`).join('')||'<p>Bu kapsamda iş bulunamadı.</p>'}</div><p data-bulk-summary aria-live="polite">Uygun işleri seçin.</p><p class="small muted">Fiyat listesi değişmez. Bu işlem tahsilat oluşturmaz. Fiyatsız işlerin mevcut TL katkısı yoktur; önizleme yalnız seçilen işlerin cari ana para artışını gösterir.</p><button class="btn primary" data-bulk-apply disabled>Seçilen işlere uygula</button></section>`;
   const ids=()=>qsa('[data-bulk-id]:checked',output).map(x=>x.dataset.bulkId),button=qs('[data-bulk-apply]',output),summary=qs('[data-bulk-summary]',output);
   const refresh=()=>{try{const s=selectedBulkPrices(preview,ids());summary.textContent=`${s.count} iş · Cari ana para: 0 ₺ → ${fmtTL(s.amount)} ₺ · fark +${fmtTL(s.amount)} ₺`;button.textContent=`Seçilen ${s.count} işe uygula`;button.disabled=false;}catch(e){summary.textContent=ids().length?e.message:'Uygun işleri seçin.';button.disabled=true;}};
   qs('[data-bulk-all]',output).onchange=e=>{qsa('[data-bulk-id]:not(:disabled)',output).forEach((c,i)=>c.checked=e.target.checked&&i<500);refresh();};
   for(const checkbox of qsa('[data-bulk-id]',output))checkbox.onchange=refresh;
   button.onclick=async()=>{
    if(busy)return;busy=true;const current=preview,selected=ids(),generation=epoch,command={key,scope:current.scope,signature:current.signature,ids:selected},controls=qsa('input,select,button',root).filter(c=>!c.disabled);controls.forEach(c=>c.disabled=true);
    try{const s=selectedBulkPrices(current,selected);if(!await confirmDialog('Toplu fiyat uygulansın mı?',`${vehicles.find(v=>v.id===current.scope.vehicle_id)?.name||'Seçili araç'} · ${s.count} fiyatsız iş · ${current.scope.unit} birimi · birim ${fmtTL(current.scope.price)} ₺ · KDV %${current.scope.kdv_rate} ${current.scope.kdv_included?'dahil':'hariç'} · cari ana para artışı ${fmtTL(s.amount)} ₺. ${current.scope.price===0?'Seçilen işler bedelsiz kaydedilecek. ':''}Yalnız seçilen işlerin fiyatları yazılacak.`,'Seçilenlere uygula'))return;
     if(!form.isConnected||generation!==epoch||preview!==current)return;
     const result=await applyBulkPrices(command);if(form.isConnected){preview=null;output.innerHTML=`<section class="card" data-bulk-receipt><h2>${result.count} işe fiyat uygulandı</h2><p>Cari ana para artışı: ${fmtTL(result.amount)} ₺</p><p>Fiyat listesi ve korunan işler değişmedi.</p><a class="btn" href="#/cari">Cari hesapları aç</a></section>`;}
    }catch(e){if(form.isConnected)error.textContent=e.message;}finally{busy=false;controls.filter(c=>c.isConnected).forEach(c=>c.disabled=false);updateSites();}
   };
  }catch(e){preview=null;output.innerHTML='';error.textContent=e.message;}finally{busy=false;}
 });
 return true;
}
