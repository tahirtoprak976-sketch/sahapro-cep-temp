import {esc,qs,toast} from './ui.js';
import {isSessionUnlocked,reauth} from './security.js';
import {startActivity} from './update-safety.js';
import {pendingFuelDeliveries,saveFuelDeliveryReview} from './fuel-delivery-db.js';
import {fuelDeliveryPlan} from './fuel-delivery-core.js';
import {fuelLitersText} from './customer-fuel-statement.js';
export async function mountFuelDeliveryReview(ctx,host){
 const panel=document.createElement('section');panel.dataset.fuelDeliveryReviews='';host.append(panel);let busy=false,dirty=false;
 const canWrite=()=>panel.isConnected&&localStorage.getItem('sp_driver')!=='1'&&document.visibilityState==='visible'&&isSessionUnlocked()&&!document.querySelector('#lock-root');
 async function render(){
  if(busy||dirty||!panel.isConnected)return;const entries=await pendingFuelDeliveries(),d={...await ctx.db.dumpAll(),meta:await ctx.db.getAll('meta')};if(busy||dirty||!panel.isConnected)return;
  panel.replaceChildren();
  for(const {packet:p}of entries){
   const form=document.createElement('form');form.className='card';form.dataset.fuelDelivery=p.id;panel.append(form);
   let plan;try{plan=fuelDeliveryPlan(p,d);}catch(e){form.innerHTML=`<h3>Mazot teslimatı · inceleme gerekli</h3><p role="alert">${esc(e.message)}</p>`;continue;}
   form.innerHTML=`<h3>${esc(p.customer)} · yalnız mazot teslimatı</h3><p>Yeni iş, TL tahsilat, fiyat veya KDV oluşturulmaz.</p><p>Güncel devir: ${esc(fuelLitersText(plan.balance_before_l))} · teslimat: ${esc(fuelLitersText(plan.received_l))} · kalan: <strong>${esc(fuelLitersText(plan.balance_after_l))}</strong></p>${p.receipts.map(r=>`<p>${esc(r.date)} · ${esc(fuelLitersText(r.liters))}<br>Kaynak: ${esc(r.source_key)}${r.description?'<br>'+esc(r.description):''}${r.allocations.map(a=>`<br>${esc(a.target==='tank'?'Depo girişi':a.vehicle)} · ${esc(a.personnel)} · ${esc(fuelLitersText(a.liters))}`).join('')}</p>`).join('')}${plan.warnings.map(w=>`<p class="notice warn" role="alert">${esc(w)}</p>`).join('')}<label class="check"><input type="checkbox" name="selected"> Gerçek teslimatı, müşteriyi ve araç/depo dağılımını kontrol ettim.</label>${plan.balance_after_l<0?'<label class="check"><input type="checkbox" name="excess"> Fazla alınan mazotu ve negatif bakiyeyi ayrıca onaylıyorum.</label>':''}<button type="submit" class="btn primary block" disabled>Mazot teslimatını kaydet</button><p role="status" data-delivery-status></p>`;
   const update=()=>{dirty=true;qs('button',form).disabled=!form.elements.selected.checked||(plan.balance_after_l<0&&!form.elements.excess.checked);};form.addEventListener('change',update);
   form.addEventListener('submit',async e=>{
    e.preventDefault();if(busy||!form.elements.selected.checked||plan.balance_after_l<0&&!form.elements.excess.checked)return;
    if(!await reauth('Müşteriden mazot teslimatı'))return;if(busy||!form.elements.selected.checked||plan.balance_after_l<0&&!form.elements.excess.checked)return;busy=true;const release=startActivity('fuel-delivery-review'),button=qs('button',form);button.disabled=true;const excessConfirmed=!!form.elements.excess?.checked,controls=[...form.querySelectorAll('input')];controls.forEach(el=>el.disabled=true);
    try{await saveFuelDeliveryReview(p.id,{selected:true,signature:plan.signature,excessConfirmed},{localApproval:true,canWrite});form.remove();dirty=!!panel.querySelector('input:checked');window.dispatchEvent(new Event('sp-remote-status'));toast('Mazot teslimatı kaydedildi','ok');}
    catch(error){qs('[data-delivery-status]',form).textContent=error.message;}
    finally{busy=false;release();controls.forEach(el=>el.disabled=false);if(form.isConnected)update();if(!dirty)await render();}
   });
  }
 }
 const refresh=()=>render().catch(()=>{});window.addEventListener('sp-remote-status',refresh);const observer=new MutationObserver(()=>{if(!panel.isConnected){window.removeEventListener('sp-remote-status',refresh);observer.disconnect();}});observer.observe(document.body,{childList:true,subtree:true});await render();
}
