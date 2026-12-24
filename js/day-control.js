// The day marker is informational. Neither opening nor completing a review posts an operation.
import {daySummary,todayStr,stableStringify} from './core.js';
import {esc,trDate,fmtNum,fmtTL,toast,confirmDialog} from './ui.js';
import {dayCloseChecks} from './day-close-core.js';
import {pendingCustomerCash} from './executive-home.js';
import {fuelLitersText} from './customer-fuel-statement.js';
import {realDate} from './work-explorer.js';

export async function daySnapshot(db) {
  const date=todayStr();
  const {data,attachments}=await db.readSnapshot({meta:false});
  const attCount={};
  for(const a of attachments) if(!a.deleted_at) attCount[a.record_type+':'+a.record_id]=1;
  const checks=dayCloseChecks(data,{date,attCount});
  const sum=daySummary(date,data);
  const held=pendingCustomerCash(data,date);
  const closed=await db.metaGet('day_closed');
  return {date,data,checks,sum,held,closed};
}

const money=value=>value==null?'Doğrulanamadı':fmtTL(value)+' ₺';
const link=(href,title,hint='')=>`<a class="dc-item" href="${esc(href)}"><span>${esc(title)}${hint?`<small>${esc(hint)}</small>`:''}</span><span aria-hidden="true">›</span></a>`;
function section(key,label,value,note,content,warning=false){
  return `<details data-dc="${key}" class="${warning?'dc-warn':''}">
    <summary><span>${esc(label)}<small>${esc(note)}</small></span><strong>${esc(value)}</strong></summary>
    <div class="dc-content">${content}</div></details>`;
}
function labels(data) {
  const map=store=>new Map(data[store].map(r=>[r.id,r.name||r.plate]));
  const customers=map('customers'),vehicles=map('vehicles'),people=map('personnel'),sites=map('sites');
  const title=w=>[customers.get(w.customer_id)||'Müşteri belirsiz',sites.get(w.site_id)].filter(Boolean).join(' · ');
  const work=(w,hint='')=>link('#/isler/'+encodeURIComponent(w.id),title(w),
    [vehicles.get(w.vehicle_id)||'Araç belirsiz',people.get(w.personnel_id),w.work_type,
      w.quantity!=null?fmtNum(w.quantity)+' '+(w.unit||''):'Miktar eksik',hint].filter(Boolean).join(' · '));
  return {customers,vehicles,people,work};
}
export function controlHTML({checks:{controls:c},date,data,held}){
  const {customers,people,work}=labels(data);
  const totalMissing=c.tickets.reduce((s,x)=>s+x.missing,0);
  const workList=rows=>rows.map(w=>work(w)).join('');
  return `<section class="dc-panel" data-day-control>
    <header><div><b>Bugünün işleri</b><small>${esc(trDate(date))} · SOLO kayıtları</small></div>
    <button class="btn sm" data-dc-refresh>Yenile</button></header>
    <div class="dc-stats">
      <a href="#/isler/kontrol?date=${date}"><strong>${c.works.length}</strong>Yapılan iş ›</a>
      <a href="#/saha-gelen" data-dc-received><strong>…</strong>Bildirim ›</a>
    </div>
    <div class="dc-rows">
    <div data-dc-inbox aria-live="polite"><p class="small">Saha bağlantısı kontrol ediliyor…</p></div>
    ${section('prices','Fiyat bekleyen işler',c.unpriced.length,'Bugün · İş kaydını aç',
      workList(c.unpriced)+link('#/isler?f=fiyatsiz','Tüm fiyatsız işleri gör','Önceki günler dahil'),c.unpriced.length)}
    ${section('tickets','Eksik döküm fişleri',totalMissing,'Bugün · '+c.tickets.length+' iş',
      c.tickets.map(x=>work(x.work,x.have+' / '+x.need+' fiş numarası')).join('')||'Bugün eksik döküm fişi bulunmadı.',totalMissing)}
    <h3>Devredenler dahil</h3>
    ${section('cash','Personeldeki nakit',money(held.personnel),'Teslim bildirilen ayrı izlenir',
      link('#/kasa','Kasa hareketleri','Teslim bildirimi, kasa kabulü bekliyor · '+money(held.reported))+
      c.cash.map(r=>link('#/kasa/'+encodeURIComponent(r.id),[people.get(r.personnel_id)||'Personel belirsiz',customers.get(r.customer_id)].filter(Boolean).join(' · '),
      [realDate(r.date)?trDate(r.date):'Tarih belirsiz',r.cash_status==='PERSONELDE'?'Personelde':'Kasa kabulü bekliyor',
       Number.isFinite(Number(r.amount))&&Number(r.amount)>0?money(r.amount):'Tutar belirsiz'].join(' · '))).join(''),c.cash.length)}
    ${section('fuel','Mazot alacağı',fuelLitersText(c.earned),'Fazla alınan · '+fuelLitersText(c.excess),
      c.fuel.map(({customer,balance})=>link(customer?'#/musteriler/'+encodeURIComponent(customer.id):'#/mazot-hesaplari',
        customer?.name||'Müşteri bağlantısını kontrol et',balance==null?'Kaynakları doğrulayın':(balance<0?'Fazla alınan ':'Alınacak ')+fuelLitersText(Math.abs(balance)))).join('')+
        link('#/mazot-hesaplari','Mazot hesaplarını aç','Araç ve depo teslimatları dahil'),c.excess!==0)}
    <h3>Tekrar kontrolü</h3>
    ${section('similar','Benzer işler',c.similar.length+' grup','Bugün · Otomatik silme yapılmaz',
      c.similar.map((rows,i)=>`<b>Grup ${i+1} · Ayrı işler mi?</b>`+workList(rows)).join('')+
      link('#/isler/kontrol?date='+date,'WhatsApp ile karşılaştır','Mesajları kayıtlardan ayrı incele'),c.similar.length)}
    </div>
  </section>`;
}

const norm=value=>String(value||'').trim().toLocaleLowerCase('tr-TR').replace(/\s+/g,'');
function showInbox(root,snap,result) {
  const ready=result.status==='ready', box=root.querySelector('[data-dc-inbox]');
  const rows=result.rows||[], today=rows.filter(r=>r.day===snap.date);
  const pending=rows.filter(r=>r.pending && (!realDate(r.day)||r.day<=snap.date));
  root.querySelector('[data-dc-received] strong').textContent=ready?today.length:'—';
  const {customers,vehicles,work}=labels(snap.data);
  const items=pending.map(r=>{
    const matches=r.kind==='work'&&r.day===snap.date&&norm(r.customer)&&norm(r.vehicle)?
      snap.checks.controls.works.filter(w=>w.unit===r.unit&&Number(w.quantity)===Number(r.quantity)&&
        norm(r.vehicle)===norm(vehicles.get(w.vehicle_id))&&norm(r.customer)===norm(customers.get(w.customer_id))):[];
    return link('#/saha-gelen?bildirim='+encodeURIComponent(r.key),[r.worker,r.label,r.customer].filter(Boolean).join(' · '),
      trDate(r.day)+' · '+r.status)+(matches.length?'<b>SOLO’da benzer iş var. Aktarmadan önce karşılaştırın.</b>'+matches.map(w=>work(w)).join(''):'');
  }).join('');
  const count=status=>pending.filter(r=>r.status===status).length;
  const note=ready?`${count('İncele')} onay · ${count('SOLO’ya hazır')} aktarım · ${count('Yarım kaldı')} yarım`:
    result.status==='unlinked'?'Yönetici bağlantısını kontrol edin':result.status==='offline'?'Çevrimdışı · Yeniden bağlanın':'Liste alınamadı · Yenileyin';
  box.innerHTML=section('pending','Bekleyen saha bildirimleri',ready?pending.length:'Bilinmiyor',note,items+
    link('#/saha-gelen','Saha Gelen Kutusu','Önceki günlerden bekleyenler dahil'),!ready||pending.length);
  return pending.length;
}

async function readInbox(){
  if(!localStorage.getItem('solo-saha-172-session'))return {status:'unlinked'};
  let timer;
  try {
    return await Promise.race([
      import('./field-ui.js').then(m=>m.readControlInbox()),
      new Promise(resolve=>{timer=setTimeout(()=>resolve({status:'unavailable'}),12000);})
    ]);
  }catch{return {status:'unavailable'};}
  finally{clearTimeout(timer);}
}
const stamp=({date,checks,sum,held,closed},inbox)=>stableStringify({date,checks,sum,held,closed,inbox});
export async function connectControls(ctx,snapshot) {
  const {root,db}=ctx, hash=location.hash;
  const here=()=>root.isConnected&&location.hash===hash;
  if(!here())return;
  const button=root.querySelector('[data-close]');
  root.querySelector('[data-dc-refresh]').onclick=()=>ctx.reload();
  // Never keep a previous manager's inbox on screen after a session change.
  const events=new AbortController();
  const refresh=()=>{if(here())ctx.reload();else events.abort();};
  window.addEventListener('storage',e=>{
    if(!e.key||['solo-saha-172-session','sp_role','sp_driver'].includes(e.key))refresh();
  },{signal:events.signal});
  for(const event of ['online','offline'])window.addEventListener(event,refresh,{signal:events.signal});
  const observer=new MutationObserver(()=>{
    if(!root.isConnected){events.abort();observer.disconnect();}
  });
  observer.observe(root.parentNode,{childList:true});
  const inbox=await readInbox();
  if(!here())return;
  const count=showInbox(root,snapshot,inbox);
  const time=new Date().toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'});
  root.querySelector('[data-dc-refresh]').textContent=time+' · Yenile';
  const {checks:{warns,controls:c}}=snapshot;
  const extra=c.similar.length+c.cash.filter(r=>r.cash_status==='TESLIM_BILDIRILDI').length+c.fuel.filter(x=>x.balance<0).length;
  const open=warns+extra+count;
  const scope=inbox.status==='ready'?'':'Saha bildirimleri doğrulanamadı. Yalnızca cihazdaki kontrolleri işaretliyorsunuz. ';
  button.textContent=scope?'Cihazdaki incelemeyi tamamla':open?'Günü kapat · '+open+' açık kontrol':'Günü kapat';
  button.disabled=false;
  button.onclick=async()=>{
    if(button.disabled||!here())return;
    button.disabled=true;
    try {
      if(!await confirmDialog('Gün sonu incelemesi',scope+open+' açık kontrol kalacak. Bu işlem kayıtları kilitlemez, iş veya kasa hareketi oluşturmaz.','İncelemeyi tamamla')||!here())return;
      const latestInbox=await readInbox();
      const latest=await daySnapshot(db);
      if(!here())return;
      if(todayStr()!==snapshot.date||stamp(snapshot,inbox)!==stamp(latest,latestInbox)){
        toast('Kayıtlar değişti. Yenilenen kontrolleri inceleyin.','warn');
        return ctx.reload();
      }
      await db.metaSet('day_closed',{date:snapshot.date,at:new Date().toISOString(),open});
      if(here()){toast('İnceleme tamamlandı','ok');ctx.reload();}
    }catch{toast('İnceleme kaydedilemedi. Yenileyip tekrar deneyin.','err');}
    finally{button.disabled=false;}
  };
}
