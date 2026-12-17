import {esc,appbar,toast,confirmDialog,promptDialog,trDate} from './ui.js';
import {isSessionUnlocked,reauth} from './security.js';
import {WORK_TYPES,EXPENSE_CATEGORIES,priceVehicleContext,uuid,stableStringify} from './core.js';
import {customerLabel,customerNameKey} from './driver-customer.js';
import {leaveLedger,addDay} from './personnel-legal/workflow.js';
import {priceDecision,candidateLabel} from './price-decision.js';
import {jobFor} from './job-core.js';
import {active,build,describe,fingerprint,items,money,single,titles,files,sourceKey} from './field-core.js';
import {duplicate,evidence,readData,post,receipt} from './field-db.js';
import * as db from './db.js';

const session='solo-saha-172-session',route='#/saha-gelen';
const allowed=()=>isSessionUnlocked()&&localStorage.getItem('sp_driver')!=='1'&&localStorage.getItem('sp_role')==='boss'
 &&(!new URLSearchParams(location.search).has('db')||['localhost','127.0.0.1'].includes(location.hostname));
const online=()=>allowed()&&!!localStorage.getItem(session);
const message=e=>({
 FIELD_ACCESS:'Bu cihazda etkin Saha yönetici oturumu gerekli.',
 FIELD_HELD:'Aktarım başka cihazda başladı. İlk cihazda tamamlayın.',
 FIELD_CLOSED:'Bildirim durumu değişti. Listeyi yenileyin.',
 FIELD_CONFLICT:'Bildirim değişti veya aynı isim zaten kayıtlı. Listeyi yenileyin.',
 FIELD_EXISTING_CUSTOMER:'Bu müşteri Saha dizininde var. Ekip ekranından eşleştirmeyi kontrol edin.',
 FIELD_EXISTING_SITE:'Bu şantiye Saha dizininde var. Ekip ekranından eşleştirmeyi kontrol edin.',
 FIELD_INVALID:'Bildirim bilgilerini kontrol edin.',
 FIELD_MATCH:'Sahadaki müşteri ve şantiyeyi doğrulayın.',
 FIELD_REASON:'Düzeltme veya ret için açıklama yazın.',
}[e.message]||(/fetch|timeout|jwt|network|rpc|postgres|session|aborted|schema cache|token/i.test(e.message)?
 'Bağlantı doğrulanamadı. İnternete bağlanıp listeyi yenileyin. İşlenmiş bir bildirimi elle yeniden girmeyin.':e.message));
async function call(cmd){
 if(!online())throw Error('FIELD_ACCESS');
 const {call:send}=await import('./field-client.js');
 const response=await send(cmd);
 if(!online())throw Error('FIELD_ACCESS');
 return response;
}
const inbox=()=>call({op:'inbox'});
function poll(root,run){
 let timer;
 const tick=async()=>{
   if(!root.isConnected)return;
   if(online()&&!document.hidden&&navigator.onLine)await run();
   if(root.isConnected)timer=setTimeout(tick,20000);
 };
 timer=setTimeout(tick,20000);
 window.addEventListener('hashchange',()=>clearTimeout(timer),{once:true});
}
export function homeHint(a){
 if(!a||!online())return;
 const run=async()=>{
  try{
   const rows=items(await inbox());
   const total=rows.filter(open).length;
   if(a.isConnected)a.textContent=total?total+' bekliyor ›':'Gelen kutusu ›';
  }catch{if(a.isConnected)a.textContent='Bağlantıyı kontrol et ›';}
 };
 void run();poll(a,run);
}
const open=r=>!r.done&&['pending','accepted'].includes(r.state);
const group=r=>r.done?'İşlendi':r.held?'Yarım kaldı':({pending:'İncele',correct:'Düzeltme istendi',rejected:'Reddedildi',accepted:'SOLO’ya hazır'})[r.state];
const field=(name,title,pairs,val='')=>`<label class="field">${esc(title)}<select name="${name}"><option value="">Seçin</option>${pairs.map(x=>{
 const [id,label]=Array.isArray(x)?x:[x,x];
 return `<option value="${esc(id)}" ${val===id?'selected':''}>${esc(label)}</option>`;
}).join('')}</select></label>`;
const input=(name,title,value='',type='text')=>`<label class="field">${esc(title)}<input name="${name}" type="${type}" maxlength="90" value="${esc(value)}"></label>`;
const card=r=>`<div class="row between"><b>${esc(titles[r.kind])}</b><span class="field-badge">${esc(group(r))}</span></div>
 <div class="small muted">${esc(trDate(r.day))} · ${esc(r.worker)}</div><p>${esc(describe(r))}</p>${r.note?`<p class="small">${esc(r.note)}</p>`:''}
 ${r.feedback?`<small>Yönetici · ${esc(r.feedback)}</small>`:''}`;
const launch='<a class="btn block" href="./ekip/" target="_blank" rel="noopener">Ekip yönetimi</a>';
const directoryLabels={vehicles:'Araç ve makine',personnel:'Personel',customers:'Müşteri',sites:'Şantiye'};
const labels={work_records:'İş',fuel_records:'Yakıt',expense_records:'Gider',maintenance_records:'Bakım'};
const nameOf=(d,store,x)=>store==='customers'?customerLabel(x,d.customers):x.name||x.plate||x.bank_name;
const pairs=(d,store)=>d[store].filter(active).map(x=>[x.id,nameOf(d,store,x)]);
export async function screen({root}){
 root.innerHTML=appbar('Saha Gelen Kutusu','Personel bildirimleri')+'<div class="field-inbox"></div>';
 const box=root.querySelector('.field-inbox');
 const here=()=>box.isConnected&&location.hash.split('?')[0]===route;
 const sessionChanged=e=>{
   if(!here()||e.key!==session&&e.key!==null)return;
   if(!online()){intro('Yönetici bağlantısını doğrulayın.');return;}
   if(box.querySelector('[data-load]')&&!box.querySelector('[data-list]'))void load();
 };
 window.addEventListener('storage',sessionChanged);
 window.addEventListener('hashchange',()=>window.removeEventListener('storage',sessionChanged),{once:true});
 let state='new',worker='',busy=false,editing=false,data,rows=[],digest;
 const err=e=>{if(here())toast(message(e),'err');};
 const intro=text=>{box.innerHTML=`<section class="card"><h2>Yönetici cihazını bağla</h2><p>${esc(text)}</p>
  <p>Aynı telefon ve Chrome profilinde Ekip bağlantısını açın. Yönetici kodunu yalnız ilk bağlantıda kullanın. Sonra bu sekmeye dönün.</p>
  ${launch}<button class="btn primary block" data-load>Bağlantıyı kontrol et</button></section>`;
  box.querySelector('[data-load]').onclick=load;};
 const loadError=e=>{if(here())intro(message(e));};
 async function load(){
  if(!here()||busy)return;
  editing=false;
  if(!online())return intro('Saha’da yönetici olarak bağlıysanız bu kutu otomatik açılır.');
  busy=true;
  box.innerHTML='<section class="card">Bildirimler alınıyor…</section>';
  try{
   data=await inbox();rows=items(data);digest=stableStringify(data);
   if(here())list();
  }catch(e){loadError(e);}
  finally{busy=false;}
 }
 function list(){
  editing=false;
  const shown=rows.filter(r=>(!worker||r.worker===worker)&&(state==='all'||(state==='new'?open(r):r.done)));
  box.innerHTML=`<section class="card"><div class="row between"><strong>${rows.filter(open).length} bekliyor</strong>
    <button class="btn sm" data-load>Yenile</button></div>
    <div class="formgrid2">${field('worker','Personel',data.team.map(t=>t.label),worker)}
    ${field('filter','Durum',[['new','Bekleyen'],['done','İşlenen'],['all','Tümü']],state)}</div>
    <div class="tiny muted">Saha onayı tek başına SOLO kaydı oluşturmaz. Açık liste 20 saniyede bir yenilenir.</div>
    <div class="field-actions"><button class="btn" data-publish>Listeleri paylaş</button>${launch}</div>
    </section><div data-list>${shown.map((r,i)=>`<article class="card ${['cash','advance','expense'].includes(r.kind)?'field-money':''}">${card(r)}
    ${open(r)?`<button class="btn primary block" data-row="${i}">${r.held?'Aktarımı kontrol et':'İncele'}</button>`:''}</article>`).join('')||'<div class="card muted">Bu seçimde bildirim yok.</div>'}</div>`;
  box.querySelector('[name=worker] option').textContent='Tüm ekip';
  box.querySelector('[name=filter] option').remove();
  box.querySelector('[name=worker]').onchange=e=>{worker=e.target.value;list();};
  box.querySelector('[name=filter]').onchange=e=>{state=e.target.value;list();};
  box.querySelector('[data-load]').onclick=load;
  box.querySelector('[data-publish]').onclick=()=>publish().catch(err);
  for(const b of box.querySelectorAll('[data-row]'))b.onclick=()=>review(shown[b.dataset.row]).catch(e=>{editing=false;err(e);});
 }
 function back(){
  box.querySelector('[data-list-back]').onclick=load;
  window.scrollTo(0,0);
 }
 async function publish(){
  if(busy)return;editing=true;
  const d=await readData();
  if(!here())return;
  const choices=[];
  const map={vehicles:'vehicle',personnel:'staff',customers:'party',sites:'site'};
  const remote={vehicles:data.fleet,personnel:data.team,customers:data.directory.customers,sites:data.directory.sites};
  const siteOwner=x=>{
   const cust=d.customers.find(c=>c.id===x.customer_id&&active(c));
   return cust&&single(remote.customers,nameOf(d,'customers',cust),c=>[c.label]);
  };
  const html=Object.entries(directoryLabels).map(([store,title])=>{
   const picks=[];
   for(const x of d[store].filter(active)){
    const label=nameOf(d,store,x);
    const party=store==='sites'?siteOwner(x):null;
    if(!label||store==='sites'&&!party)continue;
    if(single(remote[store].filter(y=>!party||y.party===party),label,y=>[y.label||y.name]))continue;
    const i=choices.push({store,x,label,party})-1;
    picks.push(`<label class="field-check"><input type="checkbox" value="${i}">${esc(label)}${party?' · '+esc(remote.customers.find(c=>c.id===party).label):''}</label>`);
   }
   return `<details><summary>${title} · ${picks.length}</summary>${picks.join('')}</details>`;
  }).join('');
  box.innerHTML=`<button class="btn" data-list-back>‹ Gelen kutusu</button><section class="card"><h2>Saha listesine ekle</h2>
   <p>Yalnız işaretlediğiniz adlar paylaşılır. Araçlar bütün ekipte görünür. Müşteri ve şantiye dizini yöneticiye aittir. Önce müşteriyi ekleyin, sonra şantiyeyi seçin.</p>
   <p class="small muted">Fiyat, bakiye, maaş, iletişim ve belge gönderilmez. Bağlı kişiye görev vermek için Ekip yönetimini açın. Mevcut kartlar değiştirilmez.</p>
   ${html}<p data-result role="status"></p><button class="btn primary block" data-share>Seçilenleri ekle</button>${launch}</section>`;
  back();
  box.querySelector('[data-share]').onclick=async()=>{
   const selected=[...box.querySelectorAll('input:checked')].map(c=>choices[c.value]);
   if(busy||!selected.length)return;
   busy=true;let count=0;
   try{
    if(!await confirmDialog('Saha dizinine eklensin mi?',selected.map(x=>x.label).join(', '),'Adları paylaş'))return;
    for(const {store,x,label,party} of selected){
     if(!here()||!active(await db.get(store,x.id)))throw Error('Liste değişti. Yenileyin.');
     const id='sl_'+await db.opHash([store,x.id]);
     await call({op:map[store],label,id,...(party?{party}:{})});count++;
    }
    toast(count+' ad eklendi.','ok');
   }catch(e){box.querySelector('[data-result]').textContent=count+' ad eklendi. '+message(e);return;}
   finally{busy=false;}
   await load();
  };
 }
 async function decide(r,action,feedback='',v,d){
  let cmd;
  if(r.group==='work'){
   cmd={op:action,request:uuid(),day:r.day,task:r.task,rev:r.revision,report:r.id,note:feedback};
   if(r.proposal&&action==='accepted'){
    const label=nameOf(d,'customers',freshChoice(d,'customers',v.customer));
    const customer=single(data.directory.customers,label,x=>[x.label]);
    const site=single(data.directory.sites.filter(x=>x.party===customer),freshChoice(d,'sites',v.site).name);
    cmd.resolution=!customer?{mode:'new_customer'}:!site?{mode:'new_site',customer}:{mode:'existing',customer,site};
   }
  }else if(r.group==='cash'){
   cmd={op:action==='accepted'?'cash_accept':'cash_reject',request:uuid(),id:r.id,feedback,reviewed:true};
  }else cmd={op:'review_request',request:r.id,state:action,reviewed:true,note:feedback};
  return call(cmd);
 }
 function freshChoice(d,store,id){return d[store].find(x=>x.id===id&&active(x));}
 async function review(r){
  if(busy)return;editing=true;busy=true;
  try{
   const d=await readData(),old=await receipt(r);
   const file=await evidence(r,call);
   if(!here())return;
   box.innerHTML=`<button class="btn" data-list-back>‹ Gelen kutusu</button><section class="card">${card(r)}<div data-photo></div></section>
   <form class="card" data-field-form><div data-choices></div>
    <div class="field-preview" data-summary></div>
    <label class="field-check"><input type="checkbox" data-verified required><span></span></label>
    <p data-error role="alert"></p><button class="btn primary block" type="submit" data-post></button>
    <div class="field-actions" data-actions></div></form>`;
   back();
   if(file){
    const url=URL.createObjectURL(file);
    const image=document.createElement('img');image.src=url;image.alt='Bildirime eklenen fotoğraf';
    image.onload=image.onerror=()=>URL.revokeObjectURL(url);
    box.querySelector('[data-photo]').append(image);
   }
   const form=box.querySelector('form'),selects=form.querySelector('[data-choices]'),error=form.querySelector('[data-error]'),
     send=form.querySelector('[data-post]'),check=form.querySelector('[data-verified]'),summary=form.querySelector('[data-summary]');
   const match=(store,name)=>single(d[store],name,x=>store==='customers'?[customerLabel(x,d.customers),x.name]:[x.name,x.plate]);
   let v={person:match('personnel',r.worker),customer:match('customers',r.customer),vehicle:match('vehicles',r.vehicle),
    type:single(WORK_TYPES.map(name=>({name,id:name})),r.activity),back:r.kind==='leave'?addDay(r.details.end):''};
   let preview;
   function controls(){
    if(old)return;
    const linked=d.sites.filter(s=>active(s)&&s.customer_id===v.customer);
    v.site=v.site??single(linked,r.site);
    let html=field('person','Bildirimi yapan personel',pairs(d,'personnel'),v.person);
    if(['work','cash'].includes(r.kind))html+=field('customer','Cari müşteri',pairs(d,'customers'),v.customer)+'<button type="button" class="btn sm" data-add="customers">+ Yeni müşteri</button>';
    if(['work','fuel','fault'].includes(r.kind))html+=field('vehicle','Araç veya makine',pairs(d,'vehicles'),v.vehicle);
    if(r.kind==='work'){
     html+=field('site','Müşterinin şantiyesi',linked.map(s=>[s.id,s.name]),v.site)+'<button type="button" class="btn sm" data-add="sites">+ Yeni şantiye</button>';
     html+=field('type','İş türü',WORK_TYPES,v.type)+input('material','Malzeme (varsa)',v.material)+field('dump','Döküm yeri (varsa)',pairs(d,'dump_sites'),v.dump);
     const work={date:r.day,unit:r.unit,customer_id:v.customer,site_id:v.site,work_type:v.type,vehicle_id:v.vehicle,material:v.material};
     if(v.site&&jobFor(d,work)?.site)html+=field('scope','Sözleşme', [['included','Anlaşmaya dahil'],['extra','Ek iş']],v.scope);
     const rates=priceDecision(d.price_book.filter(active),priceVehicleContext(work,freshChoice(d,'vehicles',v.vehicle)));
     if(rates.ambiguous)html+=field('rate','Fiyat çakışması',rates.candidates.map(c=>[c.id,candidateLabel(c)]),v.rate);
    }
    if(r.kind==='expense')html+=field('category','Masraf türü',EXPENSE_CATEGORIES,v.category)+field('method','Ödeme',['Personel Ödedi','Nakit','Kart'],v.method);
    if(r.kind==='advance'){
      html+=input('paid','Gerçek ödeme tarihi',v.paid,'date')+field('method','Ödenen avansın yöntemi',['Banka','Nakit'],v.method);
      if(v.method==='Banka')html+=field('bank','Banka hesabı',pairs(d,'bank_accounts'),v.bank);
    }
    if(r.kind==='receipt'){
     html+=field('target','Fotoğraf nereye eklensin?',Object.entries(labels),v.target);
     if(Object.hasOwn(files,v.target))html+=field('record','Aynı günün kaydı',d[v.target].filter(x=>active(x)&&x.date===r.day&&(!x.personnel_id||x.personnel_id===v.person)).map(x=>[x.id,
      [freshChoice(d,'customers',x.customer_id)?.name,freshChoice(d,'vehicles',x.vehicle_id)?.name,x.work_type||x.category||x.maint_type,
       x.quantity?x.quantity+' '+x.unit:x.liters?x.liters+' L':x.amount?money(x.amount):'',x.description,x.created_at?.slice(11,19)].filter(Boolean).join(' · ')]),v.record);
    }
    if(r.kind==='leave'){
     html+=input('back','İşe dönüş günü',v.back,'date');
     if(r.details.category==='annual'&&v.person){
      try{html+=field('year','Hak yılı',leaveLedger(d,freshChoice(d,'personnel',v.person),r.details.start).map(y=>[y.yearKey,y.yearKey+' · '+y.availableDays+' gün']),v.year);}
      catch(e){html+='<p>'+esc(e.message)+'</p>';}
     }
    }
    selects.innerHTML=html;
    for(const b of selects.querySelectorAll('[data-add]'))b.onclick=async()=>{
      if(busy)return;
      const store=b.dataset.add,site=store==='sites';
      if(site&&!v.customer){error.textContent='Önce müşteriyi seçin.';return;}
      const name=(await promptDialog(site?'Yeni şantiye':'Yeni müşteri','Adı kontrol edin',site?r.site:r.customer))?.trim();
      if(!name||!here()||!form.isConnected)return;
      if(!await confirmDialog('SOLO kartı oluşturulsun mu?',name+' · İş kaydından ayrı olarak kaydedilir.','Kart oluştur'))return;
      if(!here()||!form.isConnected||!online())return;
      try{
       if((await db.listActive(store)).some(x=>customerNameKey(x.name)===customerNameKey(name)&&(!site||x.customer_id===v.customer)))throw Error('Bu ad zaten kayıtlı. Listeden seçin.');
       if(!await reauth('Saha için kart oluştur')||!here()||!form.isConnected||!online())return;
       const created=await db.saveNew(store,{name,active:true,...(site?{customer_id:v.customer}:{})},'Saha kartı onayı');
       d[store].push(created);
       if(site)v.site=created.id;else {v.customer=created.id;delete v.site;}
       controls();refresh();
      }catch(e){error.textContent=message(e);}
    };
   }
   function refresh(){
    check.checked=false;error.textContent='';preview=null;
    if(old){summary.textContent='Yerel işlem zaten kayıtlı. Yalnız eksik ek veya sunucu teyidi tamamlanacak.';send.disabled=false;return;}
    try{const plan=build(d,r,v);duplicate(d,r,plan);preview=plan;summary.textContent=preview.summary;send.disabled=false;}
    catch(e){summary.textContent=message(e);send.disabled=true;}
   }
   controls();refresh();
   send.textContent=old?'Aktarımı tamamla':({advance:'Ödenen avansı işle',time:'Puantaja işle',cash:'Tahsilatı işle',leave:'İzin taslağına aktar',receipt:'Fotoğrafı bağla'})[r.kind]||'Onayla ve işle';
   check.nextElementSibling.textContent=old?'Yerel kaydı kontrol ettim.':({advance:'Ödemeyi fiilen yaptım. Tutarı ve hesabı kontrol ettim.',cash:'Personelin nakit aldığını, tutarı ve müşteriyi doğruladım.',time:'Fiilî saatleri ve kullanılan molayı doğruladım.'})[r.kind]||'Eşleşmeleri ve işlem sonucunu kontrol ettim.';
   selects.oninput=e=>{
    const k=e.target.name;
    v[k]=e.target.value;
    if(k==='customer')delete v.site;
    if(['customer','site','vehicle','type','material'].includes(k))delete v.rate;
    if(['customer','site'].includes(k))delete v.scope;
    if(k==='person'){delete v.year;delete v.record;}
    if(k==='target')delete v.record;
    if(e.target.tagName==='SELECT')controls();
    refresh();
   };
   selects.addEventListener('change',e=>{if(e.target.name==='material'){controls();refresh();}});
   const valid=()=>here()&&form.isConnected&&online();
   async function save(action){
    if(busy||!valid())return;
    busy=true;const submitting=action==='save';
    const choice={...v},expected=preview;
    const buttons=[...box.querySelectorAll('button,input,select')].filter(x=>!x.disabled);
    buttons.forEach(b=>b.disabled=true);
    try{
     if(!submitting){
       const reason=(await promptDialog(action==='correct'?'Düzeltme iste':'Bildirimi reddet','Personele açıklama'))?.trim();
       if(!reason||!valid())return;
       await decide(r,action,reason);
     }else{
      if(!check.checked||(!old&&!expected))return;
      const who=[freshChoice(d,'personnel',v.person)?.name,freshChoice(d,'customers',v.customer)?.name,freshChoice(d,'sites',v.site)?.name,freshChoice(d,'vehicles',v.vehicle)?.name].filter(Boolean).join(' · ');
      if(!await confirmDialog(send.textContent+'?',describe(r)+' — '+who+' — '+summary.textContent,send.textContent)||!valid())return;
      if(!await reauth('Saha bildirimini SOLO’ya işle')||!valid())return;
      let source=r;
      if(r.state==='pending'){
       const latestData=await readData();
       const plan=build(latestData,r,choice);
       if(fingerprint(plan)!==fingerprint(expected))throw Error('Bilgiler değişti.');
       duplicate(latestData,r,plan);
       await decide(r,'accepted','',choice,d);
       const latest=items(await inbox()).find(x=>sourceKey(x)===sourceKey(r));
       if(!latest||latest.state!=='accepted'||latest.done)throw Error('Durum değişti. Yenileyin.');
       source=latest;
      }
      await post({r:source,v:choice,preview:expected,call,ok:valid});
     }
     toast(submitting?'SOLO’ya işlendi.':'Yanıt personele iletildi.','ok');
     busy=false;await load();
    }catch(e){if(valid()){const saved=await receipt(r).catch(()=>null);
      error.textContent=saved?'SOLO kaydı var. Gelen kutusuna dönüp eksik teyidi tamamlayın. Elle tekrar girmeyin. '+message(e):message(e)+' Listeyi yenileyip durumu kontrol edin.';check.checked=false;}}
    finally{busy=false;buttons.forEach(b=>b.disabled=false);}
   }
   form.onsubmit=e=>{e.preventDefault();void save('save');};
   if(r.state==='pending'){
    for(const a of r.kind==='work'?['correct','rejected']:['rejected']){
     const btn=document.createElement('button');btn.type='button';btn.className='btn';btn.textContent=a==='correct'?'Düzeltme iste':'Reddet';
     btn.onclick=()=>save(a);form.querySelector('[data-actions]').append(btn);
    }
   }
  }finally{busy=false;}
 }
 await load();
 poll(box,async()=>{
   if(busy||editing)return;
   try{const latest=await inbox();
    if(!here()||editing||busy)return;
    if(digest!==stableStringify(latest)){data=latest;rows=items(latest);digest=stableStringify(data);list();}
   }catch(e){if(!editing&&!busy)loadError(e);}
 });
}
