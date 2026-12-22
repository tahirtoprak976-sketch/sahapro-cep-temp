import {fieldShareText} from '../../js/field-whatsapp-share.js';
import {units,whole,money,parseKurus,setupWorkCash,cashLabel} from './work-cash.js';
import {resetDirectory,setupDirectory,setupProposal} from './sites.js';
import {addSlips} from './slips.js';
import {showRequests,closeRequests} from "./requests.js";
import {showTeam,closeTeam} from './team.js';
import {createClient} from '@supabase/supabase-js';
import {list,enqueue,remove,replacePending} from './queue.js';

const client=createClient(FIELD_URL, FIELD_KEY, {
  auth:{storage:FIELD_TEST?sessionStorage:localStorage,storageKey:'solo-saha-172-session',detectSessionInUrl:false},
  realtime:{vsn:'1.0.0'}
});
const $=id=>document.getElementById(id);
const text=(tag,content,css='')=>{
  const el=document.createElement(tag);
  el.textContent=content; el.className=css; return el;
};
function button(title,run,css=''){
  const b=text('button',title,css); b.type='button'; b.onclick=run;return b;
}
const states={pending:'Onay bekliyor',correct:'Düzeltme istendi',accepted:'Onaylandı',rejected:'Reddedildi'};
const localDay=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Istanbul'}).format(new Date());
const human=day=>day.split('-').reverse().join('.');
const fmt=n=>n.toLocaleString('tr-TR',{maximumFractionDigits:3});
const errors={
  FIELD_TIME:'Saat ve mola sürelerini kontrol et. Başlangıç ve bitiş aynı gün olmalı.',
  FIELD_LIMIT:'Bugünkü saha talep sınırına ulaştın.',
  FIELD_STORAGE:'Fotoğraf alanı dolu. Yöneticiye haber ver.',
  FIELD_PHOTO:'16 MB veya daha küçük bir JPEG, PNG ya da WebP fotoğraf seç.',
  FIELD_ACCESS:'Bu hesabın saha erişimi kapalı. Yöneticinle görüş.',
  FIELD_PROPOSAL:'Müşteri, şantiye ve yapılan işi kontrol et.',
  FIELD_SITE_CHANGED:'Müşteri veya şantiye listesi değişti. Bildirim telefonda bekliyor. Seçimi kontrol et.',
  FIELD_MATCH:'Bu müşteriye bağlı bir şantiye seç.',
  FIELD_EXISTING_CUSTOMER:'Aynı isimde bir kayıt var. Müşteriyi ve varsa ana firmayı kontrol et.',
  FIELD_EXISTING_SITE:'Bu müşteride aynı adlı şantiye var. Kayıtlı şantiyeyi seç.',
  FIELD_VEHICLE:'Etkin bir araç veya makine ve birim seç.',
  FIELD_CASH:'Bugünün tarihini, ödeyen bilgisi ve tutarı kontrol et.',
  FIELD_DUPLICATE_CASH:'Bugün aynı ödeyen ve tutarla bildirimin var. Yeniden göndermeden yöneticiyle kontrol et.',
  FIELD_INVALID:'Bildirim geçersiz. Alanları kontrol et.',
  FIELD_SCOPE:'Bu göreve erişimin yok.',
  FIELD_CLOSED:'Bu bildirim kapanmış.',
  FIELD_CONFLICT:'Bildirim değişti veya aynı gün için bu iş zaten var. Güncel durumu kontrol et.',
  FIELD_REASON:'Düzeltme veya ret nedenini yaz.',
  FIELD_DATE:'Görev tarihini kontrol et.',
  FIELD_QUANTITY:'Miktar seçilen birime uygun değil.'
};
const explain=e=>errors[e?.message]||'İşlem doğrulanamadı. Bağlantını ve kayıt durumunu kontrol et.';
const notify=message=>$('notice').textContent=message;
let current=null;
function clear(){
  const prev=current;
  current=null;
  if(prev?.channel)void client.removeChannel(prev.channel);
  $('editor').close(); $('action').reset(); $('action').onsubmit=null;$('details').replaceChildren();
  resetDirectory();
  closeTeam();
  closeRequests();
  closeCash();
  $('board').replaceChildren();
  $('login').hidden=false;
  $('session').hidden=$('logout').hidden=true;
  notify('');
}
async function signOut(message=''){
  clear();
  $('login').hidden=true;
  await client.auth.signOut({scope:'local'}).catch(()=>{});
  $('login').hidden=false;
  notify(message);
}
async function rpc(s,cmd){
  if(current!==s)throw Error('SESSION');
  const {data,error}=await client.rpc('solo_field_command',{cmd}).abortSignal(AbortSignal.timeout(12000));
  if(error)throw error;
  if(current!==s)throw Error('SESSION');
  return data;
}
function render(s){
  if(s!==current||!s.data)return;
  const {tasks,today,manager,fleet}=s.data;
  const match=r=>(!s.worker||s.worker===r.worker)&&(!s.waiting||r.state==='pending')&&(!s.todayOnly||r.day===today);
  const reports=s.data.reports.filter(match), cash=s.data.cash.filter(match);
  const requests=(s.data.requests||[]).filter(match);
  const all=[...s.data.reports,...s.data.cash,...(s.data.requests||[])];
  const board=$('board');
  board.replaceChildren();
  $('role').textContent=(manager?'Yönetici':'Personel')+' · '+(s.online?(s.live?'Canlı':'Bağlı'):'Çevrimdışı');
  board.append(text('p',human(today),'date'),text('h1',manager?'Saha bildirimleri':'Günlük faaliyetim'));
  if(s.data.name)board.append(text('p',s.data.name,'workerName'));
  const stats=text('div','','stats');
  for(const [label,num] of [['Bekleyen',all.filter(r=>r.state==='pending').length],['Düzeltme',all.filter(r=>r.state==='correct').length],['İncelenen',all.filter(r=>r.state==='accepted'||r.state==='rejected').length]]){
    const v=text('div','');v.append(text('b',num),label); stats.append(v);
  }
  board.append(stats);
  if(manager){
    const inbox=text('a','SOLO Gelen Kutusu →','inbox');
    inbox.href='../#/saha-gelen';
    board.append(inbox);
    board.append(button('Ekibi ve görevleri yönet',()=>showTeam(s,{rpc,sync,active:()=>current===s,explain}),'manage'));
    if(!s.data.team.length)board.append(text('p','İlk kurulum için önce personel ve araç ekle. Sonra her çalışana kendi cihaz kodunu ver.','note'));
    const scheduled=tasks.filter(a=>a.starts<=today&&today<=a.ends);
    const missing=scheduled.filter(a=>!reports.some(r=>r.task===a.id&&r.day===today));
    const daily=text('div','','daily');
    daily.append(text('b',scheduled.length?'Bugün bildirim gelen görevler · '+(scheduled.length-missing.length)+' / '+scheduled.length:'Bugün planlı görev yok'));
    for(const a of missing)daily.append(text('p',a.worker+' · '+a.site+' için bildirim bekleniyor.'));
    board.append(daily);
    const filters=text('div','','filters');
    const worker=text('select','');
    worker.setAttribute('aria-label','Personel filtresi');
    worker.add(new Option('Tüm ekip',''));
    for(const t of s.data.team)worker.add(new Option(t.label,t.label));
    worker.value=s.worker||'';
    worker.onchange=()=>{s.worker=worker.value;s.inboxOpen=undefined;render(s);};
    filters.append(worker);
    for(const [key,label] of [['todayOnly','Bugün'],['waiting','Bekleyenler']]){
      const b=button(label,()=>{s[key]=!s[key];s.inboxOpen=undefined;render(s);});
      b.setAttribute('aria-pressed',String(!!s[key]));filters.append(b);
    }
    board.append(filters);
    if(s.worker||s.todayOnly||s.waiting){
      const reset=button('Filtreleri kaldır',()=>{s.worker='';s.todayOnly=s.waiting=false;s.inboxOpen=undefined;render(s);});
      const info=text('div','','row');
      info.append(text('small',String(reports.length+cash.length+requests.length)+' sonuç · sayaçlar tüm ekip'),reset);board.append(info);
    }
  }
  if(!manager){
    const shortcuts=text('div','','shortcuts');
    shortcuts.append(button('Yeni iş bildir',()=>edit(s,{id:null},null,'submit'),'secondary'),
      button('Nakit tahsilat bildir',()=>cashForm(s),'collect'));
    board.append(shortcuts);
    board.append(button('Dijital iş fişi',()=>{
      const box=$('requests'),heading=text('div','','row');
      heading.append(text('h2','Dijital iş fişi'),button('Kapat',closeRequests));
      box.replaceChildren(heading,text('p','Önce işi bildir. Onay bekleyen bugünkü işten fiş hazırla veya önceki fişini indir. İnternet gerekir.','date'));
      const eligible=reports.filter(r=>r.state==='pending'&&r.day===today||s.data.slips?.some(x=>x.slip===r.id));
      if(!eligible.length)box.append(text('p','Henüz uygun iş yok. Görevlerim veya Yeni iş bildir ile başla. Aynı işi tekrar bildirme.','note'));
      for(const r of eligible){
        const activity=r.proposal||tasks.find(t=>t.id===r.task);
        const item=text('article','');
        item.append(text('small',human(r.day)),text('b',activity.site+' · '+r.vehicle),text('p',activity.activity+' · '+fmt(r.quantity)+' '+r.unit));
        addSlips(item,s,r,activity,{rpc,sync,explain});
        box.append(item);
      }
      box.showModal();box.scrollTop=0;
    },'ticketShortcut'));

  }
  showRequests(board,s,{rpc,sync,explain,requests});
  if(cash.length){
    const pending=cash.filter(n=>n.state==='pending');
    board.append(text('h2','Nakit tahsilatlar · '+pending.length+' bekliyor'));
    for(const n of pending)board.append(cashCard(s,n));
    if(cash.length>pending.length){
      const history=text('details','');
      history.append(text('summary','İncelenen tahsilatlar ('+(cash.length-pending.length)+')'));
      for(const n of cash)if(n.state!=='pending')history.append(cashCard(s,n));
      board.append(history);
    }
  }
  const taskOf=id=>tasks.find(a=>a.id===id);
  for(const {cmd} of s.queue){
    const a=taskOf(cmd.task);
    const item=text('article','');
    item.append(text('b','Telefonda bekliyor'),text('p',human(cmd.day)+' · '+(cmd.proposal?.site||a?.site||'Görev kapalı')+' · '+(fleet.find(v=>v.id===cmd.vehicle)?.label||'Aracı kontrol et')+' · '+fmt(cmd.quantity)+' '+(cmd.unit||'')));
    if(cmd.note)item.append(text('p',cmd.note));
    const problem=s.problems.get(cmd.request);
    if(problem)item.append(text('p',problem==='FIELD_CONFLICT'?
      'Aynı gün ve araç için bu iş zaten bildirilmiş olabilir. Birimi değiştirip ikinci kez göndermeden önce mevcut bildirimi yöneticiyle kontrol et.':errors[problem],'note'));
    if(problem==='FIELD_SITE_CHANGED'&&cmd.proposal&&!manager){
      item.append(button('Seçimi düzelt',()=>edit(s,{id:null,...cmd.proposal},null,'submit',cmd),'primary'));
    }
    item.append(button('Gönderimi yeniden dene',()=>sync(s)),button('Cihazdaki kopyayı kaldır',async()=>{
      if(!confirm('Yalnız telefondaki bekleyen kopya silinecek. Sunucuya ulaşmış bildirimler korunur. Devam edilsin mi?'))return;
      await remove(s.uid,cmd);
      await sync(s);
    }));
    board.append(item);
  }
  if(!manager){
    board.append(text('h2','Görevlerim'));
    const available=tasks.filter(t=>t.starts<=today&&t.ends>=today);
    if(!available.length)board.append(text('p','Bugün için görev atanmadı.'));
    for(const a of available){
      const item=text('article','');
      const used=reports.filter(r=>r.task===a.id&&r.day===today).map(r=>r.vehicle_id);
      for(const {cmd} of s.queue)if(cmd.task===a.id&&cmd.day===today)used.push(cmd.vehicle);
      item.append(text('small','BUGÜN','eyebrow'),text('h2',a.site),text('p','Planlanan iş · '+a.activity));
      if(fleet.some(v=>!used.includes(v.id)))
        item.append(button(used.length?'Başka araçla iş bildir':'Günlük toplamı bildir',()=>edit(s,a,null,'submit'),'primary'));
      else item.append(text('p',fleet.length?'Tüm araçlar için bildirim var.':'Etkin araç bulunamadı.','date'));
      board.append(item);
    }
  }
  board.append(text('h2',manager?'İnceleme listesi':'Bildirimlerim'));
  if(!reports.length)board.append(text('p','Bu listede iş bildirimi yok.'));
  const priority=manager?'pending':'correct';
  for(const r of [...reports].sort((x,y)=>Number(y.state===priority)-Number(x.state===priority))){
    const a=r.proposal?{id:null,worker:r.worker,...r.proposal}:taskOf(r.task);
    const el=text('article',''), row=text('div','','row');
    row.append(text('span',human(r.day),'date'),text('span',states[r.state],'pill '+r.state));
    el.append(row);
    if(r.proposal)el.append(text('small','YENİ İŞ','eyebrow'),text('b',a.customer));
    el.append(text('h2',a.site+' · '+fmt(r.quantity)+' '+r.unit),text('p',a.worker+' · '+r.vehicle),text('p',(r.proposal?'Yapılan iş · ':'Planlanan iş · ')+a.activity));
    if(r.resolution){
      const mode={existing:'Eşleştirildi',new_site:'Yeni şantiye önerisi',new_customer:'Yeni müşteri önerisi'};
      el.append(text('p',mode[r.resolution.mode]+' · '+r.resolution.customerLabel+' / '+r.resolution.siteLabel,'note'));
    }
    const linked=s.data.cash.find(c=>c.report_id===r.id);
    if(linked)el.append(text('p','Nakit · '+cashLabel(linked)+' · '+states[linked.state],'note'));
    if(r.note)el.append(text('p',r.note));
    if(r.feedback)el.append(text('p','Yönetici • '+r.feedback,'note'));
    addSlips(el,s,r,a,{rpc,sync,explain});
    // Only a visible, server-confirmed employee report can be shared. No queue,
    // rejected/correction-required report, cash fields, notes or session data.
    if(!manager&&s.online&&['pending','accepted'].includes(r.state)){
      const message=fieldShareText(r,a);
      if(message){
        const share=button("WhatsApp’ta paylaş",async()=>{
          if(current!==s||!s.online||!navigator.onLine){notify('Önce internete bağlanıp bildirimin güncel durumunu kontrol et.');return;}
          share.disabled=true;notify('');
          try{
            if(navigator.share&&(!navigator.canShare||navigator.canShare({text:message}))){
              await navigator.share({text:message});
              notify('Paylaşım ekranı açıldı. WhatsApp iş grubunda gönderildiğini kontrol et.');
            }else{
              // No unsupported group link or automated messaging. User chooses destination.
              if(!navigator.clipboard?.writeText)throw Error('COPY_UNAVAILABLE');
              await navigator.clipboard.writeText(message);
              notify('Mesaj kopyalandı. WhatsApp iş grubunu açıp yapıştır ve gönder.');
            }
          }catch(error){
            if(error.name==='AbortError')notify('Paylaşım tamamlanmadı. İş bildirimin değişmedi.');
            else notify('Paylaşım tamamlanmadı. Aşağıdaki Metni kopyala seçeneğini kullan.');
          }finally{share.disabled=false;}
        },'waShare');
        const copy=button('Metni kopyala',async()=>{
          if(current!==s||!s.online||!navigator.onLine){notify('Önce internete bağlanıp bildirimi güncelle.');return;}
          try{await navigator.clipboard.writeText(message);notify('Mesaj kopyalandı. Yalnız iş grubuna yapıştır.');}
          catch{notify('Kopyalama desteklenmiyor. WhatsApp’ta paylaş düğmesini dene.');}
        });
        el.append(share,copy);
      }
    }
    if(manager&&r.state==='pending'){
      const actions=text('div','','actions');
      for(const [label,op,cls] of [['Onayla','accepted','primary'],['Düzeltme iste','correct',''],['Reddet','rejected','danger']])
        actions.append(button(r.proposal&&op==='accepted'?'İncele':label,()=>edit(s,a,r,op),cls));
      el.append(actions);
    }
    if(!manager&&r.state==='correct'&&!s.queue.some(v=>v.cmd.report===r.id))
      el.append(button('Bildirimi düzelt',()=>edit(s,a,r,'submit'),'primary'));
    board.append(el);
  }
}
async function sync(s){
  if(!s||s!==current)return;
  if(s.busy){s.again=true;return;}
  s.busy=true;
  try{
    s.queue=await list(s.uid);
    if(!navigator.onLine)throw Error('OFFLINE');
    s.data=await rpc(s,{op:'feed'});
    s.online=true;
    for(const {cmd} of s.queue){
      try{
        await rpc(s,cmd);
        await remove(s.uid,cmd);
        s.problems.delete(cmd.request);
      }catch(err){
        if(!errors[err.message]||err.message==='FIELD_ACCESS')throw err;
        s.problems.set(cmd.request,err.message);
      }
    }
    if(s.queue.length){
      s.queue=await list(s.uid);
      s.data=await rpc(s,{op:'feed'});
    }
    if(current===s)notify(s.queue.length?'Gönderilemeyen bildirimi kontrol et.':'');
  }catch(e){
    if(current!==s)return;
    if(e.message==='FIELD_ACCESS'||['PGRST301','PGRST303','42501'].includes(e.code))return signOut(explain(e));
    s.online=false;
    if(!s.data){$('role').textContent='Bağlantı bekleniyor';}
    notify(s.data?'Bağlantı kurulamadı. Son görülen bilgiler gösteriliyor.':'Görevler yüklenemedi. Bağlantını ve tarayıcı depolama iznini kontrol et.');
  }finally{
    s.busy=false;render(s);
    if(s.again){s.again=false;void sync(s);}
  }
}
function edit(s,a,r,op,pending=null){
  const form=$('action'), q=form.elements.quantity, note=form.elements.note;
  form.inert=false;
  const sending=op==='submit', day=pending?.day||r?.day||s.data.today;
  const labels={submit:r?'Düzeltmeyi gönder':'Bildirimi gönder',accepted:'Bildirimi onayla',correct:'Düzeltme iste',rejected:'Bildirimi reddet'};
  $('title').textContent=$('confirm').textContent=labels[op];
  $('details').replaceChildren(text('p',human(day)+' · '+a.worker),text('b',a.site),text('p','Planlanan iş · '+a.activity));
  resetDirectory();
  const proposed=a.id===null;
  const writing=proposed&&sending, matching=proposed&&op==='accepted';
  $('proposalFields').hidden=$('proposalFields').disabled=!writing;
  $('resolutionFields').hidden=$('resolutionFields').disabled=!matching;
  const {party,place,activity,mode,customerId,siteId}=form.elements;
  party.value=a.customer||'';place.value=a.site||'';activity.value=a.activity||'';
  const readSite=writing?setupProposal(s.data.siteChoices||[],s.data.customerChoices||[],!!pending):null;
  if(proposed){
    $('title').textContent=writing?'Yeni iş bildir':'Yeni işi incele';
    $('details').replaceChildren(text('p',human(day)+(r?' · '+a.worker:'')));
    if(!writing)$('details').append(text('b',a.customer+' · '+a.site),text('p',a.activity));
    if(matching)setupDirectory(s.data.directory,a);
  }
  if(pending){
    $('title').textContent='Seçimi düzelt';
    $('details').append(text('p','Önceki seçim · '+a.customer+' / '+a.site,'note'));
  }
  if(r)$('details').append(text('p',r.vehicle+' · '+fmt(r.quantity)+' '+r.unit+' · '+(r.feedback||r.note||'Açıklama yok'),'note'));
  const readCash=setupWorkCash(form,sending&&!r&&!pending,proposed);
  const linked=r&&s.data.cash.find(c=>c.report_id===r.id);
  if(linked)$('details').append(text('p','Ayrı tahsilat bildirimi · '+cashLabel(linked)+' · '+states[linked.state],'note'));
  const {vehicle,unit}=form.elements;
  $('vehicleFields').hidden=vehicle.disabled=unit.disabled=!sending;
  vehicle.replaceChildren(new Option('Araç seç',''));
  for(const v of s.data.fleet){
    const taken=s.data.reports.some(x=>x.id!==r?.id&&x.task===a.id&&x.day===day&&x.vehicle_id===v.id)
      ||s.queue.some(x=>x.cmd.task===a.id&&x.day===day&&x.cmd.vehicle===v.id);
    if(proposed||!taken)vehicle.add(new Option(v.label,v.id));
  }
  vehicle.value=pending?.vehicle||r?.vehicle_id||'';
  unit.replaceChildren(new Option('Birim seç',''),...units.map(u=>new Option(u,u)));
  const extra=s.data.reports.some(x=>x.task===a.id&&x.day===day)||s.queue.some(x=>x.cmd.task===a.id&&x.day===day);
  unit.value=pending?.unit||r?.unit||(proposed||extra?'':a.unit);
  $('number').hidden=!sending;
  const keys=units.map(u=>button(u,()=>{
    unit.value=u;
    unit.dispatchEvent(new Event('input',{bubbles:true}));
    unit.onchange();
  }));
  $('unitKeys').replaceChildren(...keys);
  unit.onchange=()=>{
    keys.forEach(b=>b.setAttribute('aria-pressed',String(b.textContent===unit.value)));
    q.inputMode=whole(unit.value)?'numeric':'decimal';
    $('number').firstChild.nodeValue='Günlük toplam';
  };
  unit.onchange();
  $('noteLabel').textContent=sending?'Not (isteğe bağlı)':op==='accepted'?'Yanıt (isteğe bağlı)':'Neden';
  note.required=!sending&&op!=='accepted';
  note.value=sending?pending?.note||r?.note||'':'';
  q.value=(pending||r)?String((pending||r).quantity).replace('.',','):'';
  $('error').textContent='';
  $('confirm').disabled=false;
  const cmd=pending?{...pending}:{op,request:crypto.randomUUID(),task:a.id,day,rev:r?.revision||0};
  if(r)cmd.report=r.id;
  form.onsubmit=async e=>{
    e.preventDefault();
    if(s!==current||$('confirm').disabled)return;
    if(sending&&!r&&!pending&&(day!==s.data.today||day!==localDay())){
      $('error').textContent='İşlem günü değişmiş olabilir. Saatini kontrol et ve sayfayı yenile.';
      return;
    }
    const info=note.value.trim();
    if(note.required&&!info){$('error').textContent=errors.FIELD_REASON;return;}
    const body={...cmd,note:info};
    if(op==='accepted')body.slipCount=(s.data.slips||[]).filter(x=>x.slip===r.id&&x.rev===r.revision).length;
    if(writing){
      const choice=readSite();
      if(!choice){$('error').textContent=errors.FIELD_MATCH;return;}
      body.proposal={customer:choice.customer,site:choice.site,activity:activity.value.trim()};
      body.siteMode=choice.siteMode;
      if(!Object.values(body.proposal).every(Boolean)){$('error').textContent=errors.FIELD_PROPOSAL;return;}
    }
    if(matching){
      if(mode.value==='existing'&&(siteId.disabled||!siteId.value)){
        $('error').textContent=errors.FIELD_MATCH;return;
      }
      body.resolution={mode:mode.value};
      if(!customerId.disabled)body.resolution.customer=customerId.value;
      if(!siteId.disabled)body.resolution.site=siteId.value;
    }
    if(sending){
      const v=q.value.trim().replace(',','.'), n=Number(v);
      if(!/^\d{1,5}(\.\d{1,3})?$/.test(v)||!(n>0&&n<=99999)||(whole(unit.value)&&!Number.isInteger(n))||(unit.value==='Saat'&&n>24)||(unit.value==='Yevmiye'&&n>1)){
        $('error').textContent=errors.FIELD_QUANTITY+(whole(unit.value)?' '+unit.value+' için pozitif tam sayı gir.':'');return;
      }
      body.vehicle=vehicle.value; body.unit=unit.value; body.quantity=n;
    }
    $('confirm').disabled=true;
    if(matching)$('resolutionFields').disabled=true;
    try{
      readCash(body,s.online);
      if(body.cash){
        form.inert=true;
        const result=await rpc(s,body);
        if(!result?.cash_id)throw Error('FIELD_CASH');
      }else if(pending){
        await replacePending(s.uid,pending,body);
        s.problems.delete(pending.request);
      }else if(sending)await enqueue(s.uid,body);
      else await rpc(s,body);
      if(current===s&&form.onsubmit===submitWork)$('editor').close();
    }catch(err){
      if(current!==s||form.onsubmit!==submitWork)return;
      $('error').textContent=err.name==='CashInput'?err.message:err.name==='ConstraintError'?'Bu gün için zaten bekleyen bir bildirim var.':explain(err);
      if(err.message==='FIELD_ACCESS')return signOut(explain(err));
    }finally{
      if(form.onsubmit===submitWork){
        form.inert=false;
        if(matching)$('resolutionFields').disabled=false;
        $('confirm').disabled=false;
      }
      void sync(s);
    }
  };
  const submitWork=form.onsubmit;
  $('editor').showModal();
  $('editor').scrollTop=0;
}

function cashCard(s,n){
  const item=text('article','','cash');
  const row=text('div','','row');
  row.append(text('span',human(n.day),'date'),text('span',n.state==='accepted'?'Bildirim onaylandı':states[n.state],'pill '+n.state));
  item.append(row,text('h2',n.payer+' · '+money(n.kurus)),text('p','Elden alan · '+n.worker));
  const work=n.report_id&&s.data.reports.find(r=>r.id===n.report_id);
  if(work)item.append(text('p',work.vehicle+' · '+fmt(work.quantity)+' '+work.unit+' · '+(work.proposal?.site||s.data.tasks.find(t=>t.id===work.task)?.site||'')));
  if(n.feedback)item.append(text('p',n.feedback,'note'));
  if(n.state!=='rejected')item.append(text('p',n.custody==='reported'?'Teslim bildirildi. Kasayı SOLO’da doğrula.':'Kasaya teslim doğrulanmadı.','date'));
  if(s.data.manager&&n.state==='pending'){
    const actions=text('div','','actions');
    actions.append(button('Bildirimi incele',()=>cashForm(s,n),'primary'),
      button('Reddet',()=>cashForm(s,n,true),'danger'));
    item.append(actions);
  }
  return item;
}
function closeCash(){
  $('cashDialog').close();
  $('cashForm').reset();
  $('cashForm').onsubmit=null;
  $('cashDetails').replaceChildren();
  $('cashError').textContent='';
  $('cashCheck').textContent='';
}
$('cashCancel').onclick=closeCash;
$('cashDialog').oncancel=e=>{e.preventDefault();closeCash();};
function cashForm(s,n=null,reject=false){
  const form=$('cashForm'), {payer,amount,verified,feedback}=form.elements;
  const send=$('cashSend'), error=$('cashError');
  const day=n?.day||s.data.today;
  const request=crypto.randomUUID();
  form.reset();
  send.disabled=false;
  $('cashTitle').textContent=n?'Nakit tahsilat bildirimi':'Nakit tahsilat bildir';
  $('cashDetails').replaceChildren(text('p',human(day)));
  if(n)$('cashDetails').append(text('b',n.payer+' · '+money(n.kurus)),text('p','Elden alan · '+n.worker));
  if(n?.report_id)$('cashDetails').append(text('p',cashLabel(n),'note'));
  $('receiptFields').hidden=payer.disabled=amount.disabled=!!n;
  $('reasonField').hidden=feedback.disabled=!reject;
  send.textContent=!n?'Tahsilatı bildir':reject?'Bildirimi reddet':'Bildirimi onayla';
  const parse=()=>parseKurus(amount.value);
  const update=()=>{
    verified.checked=false;
    $('cashCheck').textContent=n?'Ödeyen kişiyi, tutarı ve parayı alan personeli kontrol ettim.':
      parse()?'Bu müşteriden '+money(parse())+' nakit aldım.':'Parayı elden aldım.';
  };
  payer.oninput=amount.oninput=feedback.oninput=update;
  update();
  form.onsubmit=async e=>{
    e.preventDefault();
    if(current!==s||send.disabled||!verified.checked)return;
    if(!navigator.onLine){error.textContent='Nakit bildirimi için internet bağlantısı gerekli.';return;}
    const kurus=parse();
    if(!n&&(day!==localDay()||payer.value.trim().length<2||!kurus)){
      error.textContent='Bugünün tarihini ve ödeyen adını kontrol et. Tutarı binlik ayırmadan yaz. Örnek 2500,50 TL.';return;
    }
    if(reject&&!feedback.value.trim()){error.textContent=errors.FIELD_REASON;return;}
    const cmd=n?{op:reject?'cash_reject':'cash_accept',request,id:n.id,reviewed:true,feedback:feedback.value.trim()}:
      {op:'cash_submit',request,day,payer:payer.value.trim(),kurus,received:true};
    send.disabled=true;
    try{
      await rpc(s,cmd);
      if(current===s&&form.onsubmit===submit)closeCash();
    }catch(err){
      if(current!==s||form.onsubmit!==submit)return;
      if(err.message==='FIELD_ACCESS')return signOut(explain(err));
      error.textContent=errors[err.message]||'Sonuç doğrulanamadı. Tekrar göndermeden önce tahsilat listesini kontrol et.';
    }finally{
      if(form.onsubmit===submit)send.disabled=false;
      void sync(s);
    }
  };
  const submit=form.onsubmit;
  $('cashDialog').showModal();
}

async function enter(uid){
  if(current?.uid===uid)return;
  clear();
  const s=current={uid,live:false,online:false,queue:[],problems:new Map()};
  $('login').hidden=true;
  $('logout').hidden=$('session').hidden=false;
  $('role').textContent='Bağlanıyor…';
  await sync(s);
  if(s!==current)return;
  s.channel=client.channel('field-'+uid)
    .on('postgres_changes',{event:'*',schema:'public',table:'solo_field_signal',filter:'recipient=eq.'+uid},()=>sync(s))
    .subscribe(status=>{
      if(current!==s)return;
      s.live=status==='SUBSCRIBED';
      if(s.live)void sync(s);else render(s);
    });
}
if(FIELD_TEST){
  $('codeEntry').hidden=true;$('testEntry').hidden=false;
  $('login').querySelector('button').textContent='Giriş yap';
  $('intro').textContent='Yalnız sentetik hesaplarla yerel deneme.';
}else{
  $('login').device.required=true;
  $('logout').textContent='Cihazı ayır';
}
$('login').onsubmit=async e=>{
  e.preventDefault();
  const login=e.currentTarget, button=login.querySelector('button');
  button.disabled=true;
  try{
    let res;
    notify('Bağlanıyor…');
    if(FIELD_TEST)res=await client.auth.signInWithPassword({email:login.email.value.trim(),password:login.password.value});
    else{
      const code=login.device.value.replace(/\s+/g,'').toLowerCase();
      if(!/^[a-f0-9]{32,64}$/.test(code))throw Error('CODE');
      const {data,error}=await client.functions.invoke('solo-field-activate',{body:{code}});
      if(error||!data?.access_token||!data?.refresh_token)throw Error('CODE');
      res=await client.auth.setSession(data);
    }
    if(res.error||!res.data.user)throw Error('SESSION');
    login.reset();await enter(res.data.user.id);
  }catch{notify('Giriş yapılamadı. Bağlantıyı ve kodun süresini kontrol et. Kullanılmış kod tekrar açılmaz.');}
  finally{button.disabled=false;}
};
$('logout').onclick=async()=>{
  if(!FIELD_TEST){
    if(!navigator.onLine||!current?.online||current?.busy||current?.queue.length){notify('Önce internete bağlanıp bekleyen bildirimleri kontrol et.');return;}
    if(!confirm('Bu cihazın bağlantısı kesilecek. Yeniden giriş için yeni cihaz kodu gerekir. Devam edilsin mi?'))return;
  }
  await signOut();
};
$('refresh').onclick=()=>sync(current);
$('editor').oncancel=e=>{if($('action').inert)e.preventDefault();};
$('cancel').onclick=()=>$('editor').close();
client.auth.onAuthStateChange((ev,session)=>{
  if(ev==='SIGNED_OUT'||(current&&session&&session.user.id!==current.uid))clear();
});
for(const event of ['online','offline','pageshow'])window.addEventListener(event,()=>sync(current));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void sync(current);});
setInterval(()=>{if(!document.hidden&&navigator.onLine)void sync(current);},60000);
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>notify('Çevrimdışı açılış hazırlanamadı.'));
if(window.top!==window.self){document.body.replaceChildren();throw Error('FRAME');}
const {data:{session}}=await client.auth.getSession();
if(session)await enter(session.user.id);else clear();
