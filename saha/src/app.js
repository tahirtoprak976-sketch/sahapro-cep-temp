import {createClient} from '@supabase/supabase-js';
import {list,enqueue,remove} from './queue.js';

const client=createClient(FIELD_URL, FIELD_KEY, {
  auth:{storage:sessionStorage,detectSessionInUrl:false},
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
  FIELD_ACCESS:'Bu hesabın saha erişimi kapalı. Yöneticinle görüş.',
  FIELD_SCOPE:'Bu göreve erişimin yok.',
  FIELD_CLOSED:'Bu bildirim kapanmış.',
  FIELD_CONFLICT:'Bildirim değişti. Güncel durumu kontrol et.',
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
  const {tasks,reports,today,manager}=s.data;
  const board=$('board');
  board.replaceChildren();
  $('role').textContent=(manager?'Yönetici':'Personel')+' · '+(s.online?(s.live?'Canlı':'Bağlı'):'Çevrimdışı');
  board.append(text('p',human(today),'date'),text('h1',manager?'Saha bildirimleri':'Günlük faaliyetim'));
  const stats=text('div','','stats');
  for(const [label,num] of [['Bekleyen',reports.filter(r=>r.state==='pending').length],['Düzeltme',reports.filter(r=>r.state==='correct').length],['Onaylanan',reports.filter(r=>r.state==='accepted').length]]){
    const v=text('div','');v.append(text('b',num),label); stats.append(v);
  }
  board.append(stats);
  if(manager){
    const scheduled=tasks.filter(a=>a.starts<=today&&today<=a.ends);
    const missing=scheduled.filter(a=>!reports.some(r=>r.task===a.id&&r.day===today));
    const daily=text('div','','daily');
    daily.append(text('b',scheduled.length?'Bugün bildirim gelen görevler · '+(scheduled.length-missing.length)+' / '+scheduled.length:'Bugün planlı görev yok'));
    for(const a of missing)daily.append(text('p',a.worker+' · '+a.vehicle+' · '+a.site+' için bildirim bekleniyor.'));
    board.append(daily);
  }
  const taskOf=id=>tasks.find(a=>a.id===id);
  for(const {cmd} of s.queue){
    const a=taskOf(cmd.task);
    const item=text('article','');
    item.append(text('b','Telefonda bekliyor'),text('p',human(cmd.day)+' · '+(a?.site||'Görev kapalı')+' · '+fmt(cmd.quantity)+' '+(a?.unit||'')));
    if(cmd.note)item.append(text('p',cmd.note));
    if(s.problems.has(cmd.request))item.append(text('p',s.problems.get(cmd.request),'note'));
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
      const sent=reports.find(r=>r.task===a.id&&r.day===today);
      item.append(text('small',a.vehicle,'eyebrow'),text('h2',a.site),text('p',a.activity+' · '+a.unit));
      if(!sent && !s.queue.some(v=>v.task===a.id&&v.day===today))
        item.append(button('Günlük toplamı bildir',()=>edit(s,a,null,'submit'),'primary'));
      else item.append(text('p',sent?states[sent.state]:'Gönderim bekliyor','date'));
      board.append(item);
    }
  }
  board.append(text('h2',manager?'İnceleme listesi':'Bildirimlerim'));
  if(!reports.length)board.append(text('p','Henüz bildirim yok.'));
  const priority=manager?'pending':'correct';
  for(const r of [...reports].sort((x,y)=>Number(y.state===priority)-Number(x.state===priority))){
    const a=taskOf(r.task);
    const el=text('article',''), row=text('div','','row');
    row.append(text('span',human(r.day),'date'),text('span',states[r.state],'pill '+r.state));
    el.append(row,text('h2',a.site+' · '+fmt(r.quantity)+' '+a.unit),text('p',a.worker+' · '+a.vehicle),text('p',a.activity));
    if(r.note)el.append(text('p',r.note));
    if(r.feedback)el.append(text('p','Yönetici • '+r.feedback,'note'));
    if(manager&&r.state==='pending'){
      const actions=text('div','','actions');
      for(const [label,op,cls] of [['Onayla','accepted','primary'],['Düzeltme iste','correct',''],['Reddet','rejected','danger']])
        actions.append(button(label,()=>edit(s,a,r,op),cls));
      el.append(actions);
    }
    if(!manager&&r.state==='correct'&&!s.queue.some(v=>v.task===a.id&&v.day===r.day))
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
        s.problems.set(cmd.request,explain(err));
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
    notify(s.data?'Bağlantı kurulamadı. Son görülen bilgiler gösteriliyor.':'Görevler yüklenemedi. Bağlantını ve tarayıcı depolama iznini kontrol et.');
  }finally{
    s.busy=false;render(s);
    if(s.again){s.again=false;void sync(s);}
  }
}
function edit(s,a,r,op){
  const form=$('action'), q=form.elements.quantity, note=form.elements.note;
  const sending=op==='submit', day=r?.day||s.data.today;
  const labels={submit:r?'Düzeltmeyi gönder':'Bildirimi gönder',accepted:'Bildirimi onayla',correct:'Düzeltme iste',rejected:'Bildirimi reddet'};
  $('title').textContent=$('confirm').textContent=labels[op];
  $('details').replaceChildren(text('p',human(day)+' · '+a.worker),text('b',a.site+' · '+a.vehicle),text('p',a.activity));
  if(r)$('details').append(text('p',fmt(r.quantity)+' '+a.unit+' · '+(r.feedback||r.note||'Açıklama yok'),'note'));
  $('number').hidden=!sending;
  $('number').firstChild.nodeValue='Günlük toplam ('+a.unit+')';
  $('noteLabel').textContent=sending?'Not (isteğe bağlı)':op==='accepted'?'Yanıt (isteğe bağlı)':'Neden';
  note.required=!sending&&op!=='accepted';
  note.value=sending?r?.note||'':'';
  q.value=r?String(r.quantity).replace('.',','):'';
  $('error').textContent='';
  $('confirm').disabled=false;
  const cmd={op,request:crypto.randomUUID(),task:a.id,day,rev:r?.revision||0};
  form.onsubmit=async e=>{
    e.preventDefault();
    if(s!==current||$('confirm').disabled)return;
    if(sending&&!r&&(day!==s.data.today||day!==localDay())){
      $('error').textContent='İşlem günü değişmiş olabilir. Saatini kontrol et ve sayfayı yenile.';
      return;
    }
    const info=note.value.trim();
    if(note.required&&!info){$('error').textContent=errors.FIELD_REASON;return;}
    const body={...cmd,note:info};
    if(sending){
      const v=q.value.trim().replace(',','.'), n=Number(v);
      if(!/^\d{1,5}(\.\d{1,3})?$/.test(v)||!(n>0&&n<=99999)||(a.unit==='Sefer'&&!Number.isInteger(n))||(a.unit==='Saat'&&n>24)||(a.unit==='Yevmiye'&&n>1)){
        $('error').textContent=errors.FIELD_QUANTITY;return;
      }
      body.quantity=n;
    }
    $('confirm').disabled=true;
    try{
      if(sending)await enqueue(s.uid,body);
      else await rpc(s,body);
      if(current===s)$('editor').close();
    }catch(err){
      $('error').textContent=err.name==='ConstraintError'?'Bu gün için zaten bekleyen bir bildirim var.':explain(err);
      if(err.message==='FIELD_ACCESS')return signOut(explain(err));
    }finally{
      $('confirm').disabled=false;
      void sync(s);
    }
  };
  $('editor').showModal();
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
$('login').onsubmit=async e=>{
  e.preventDefault();
  const login=e.currentTarget, button=login.querySelector('button');
  button.disabled=true;
  try{
    const {data,error}=await client.auth.signInWithPassword({email:login.email.value.trim(),password:login.password.value});
    if(error)throw error;
    login.reset();await enter(data.user.id);
  }catch{notify('Giriş yapılamadı. Hesabını ve bağlantını kontrol et.');}
  finally{button.disabled=false;}
};
$('logout').onclick=()=>signOut();
$('refresh').onclick=()=>sync(current);
$('cancel').onclick=()=>$('editor').close();
client.auth.onAuthStateChange(ev=>{if(ev==='SIGNED_OUT')clear();});
for(const event of ['online','offline','pageshow'])window.addEventListener(event,()=>sync(current));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void sync(current);});
setInterval(()=>{if(!document.hidden&&navigator.onLine)void sync(current);},60000);
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>notify('Çevrimdışı açılış hazırlanamadı.'));
const {data:{session}}=await client.auth.getSession();
if(session)await enter(session.user.id);else clear();
