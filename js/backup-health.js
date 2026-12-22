// No restore, network, mutable database or storage API.
import {APP_ID,ENTITY_STORES,SCHEMA_VERSION,stableStringify,mergePreview,auditFormatOnly} from './core.js';
import {decodeBackup,backupKind,MAX_BACKUP_FILE} from './backup-crypt.js';
const names={work_records:'Saha işi',fuel_records:'Yakıt',fuel_tank_movements:'Tank hareketi',customers:'Müşteri',vehicles:'Araç',personnel:'Personel',hakedis:'Hakediş',slips:'Fiş',cash_records:'Kasa',expense_records:'Gider',documents:'Belge',sites:'Şantiye',audit_log:'İşlem geçmişi',cari_movements:'Cari',price_book:'Fiyat kartı',attachments:'Ek',aliases:'Diğer adlar'};
const label=k=>names[k]||k;
const fieldLabels={date:'Tarih',quantity:'Miktar',amount:'Tutar',total:'Toplam',unit_price:'Birim fiyat',price:'Fiyat',unit:'Birim',work_type:'Yapılan iş',payment_status:'Ödeme durumu',status:'Durum',updated_at:'Güncelleme',created_at:'Oluşturulma',deleted_at:'Silinme',liters:'Litre',hours:'Saat',count:'Adet',plate:'Plaka'};
const visible=new Set(['date','quantity','amount','total','unit_price','price','unit','work_type','payment_status','status','updated_at','created_at','deleted_at','liters','hours','count','plate']);
const plain=val=>JSON.parse(JSON.stringify(val));
const bad=()=>{throw Error('format')};
function mapRows(rows){
 if(!Array.isArray(rows))bad();
 const m=new Map();
 rows.forEach((r,i)=>{if(!r||typeof r.id!=='string'||!r.id.trim()||m.has(r.id))bad();m.set(r.id,{r,n:i+1})});return m
}
function fields(a,b,show){
 const out=[];
 for(const k of new Set([...Object.keys(a),...Object.keys(b)])){
  const hasA=Object.hasOwn(a,k),hasB=Object.hasOwn(b,k);
  if(hasA===hasB&&stableStringify(a[k])===stableStringify(b[k]))continue;
  const text=(v,has)=>!has?'Alan yok':v===undefined?'Tanımsız':v===null?'Boş':
    show&&visible.has(k)&&['string','number','boolean'].includes(typeof v)?JSON.stringify(v).slice(0,95):'Değer gizli';
  out.push({key:/^[A-Za-z_][A-Za-z0-9_]{0,47}$/.test(k)&&!/token|secret|phone|password|pin|key|credential/i.test(k)?k:'Özel alan',a:text(a[k],hasA),b:text(b[k],hasB)})
 }
 return out
}
function checkShape(obj){
 if(obj?.app!==APP_ID||obj.schema_version!==SCHEMA_VERSION||!obj.coverage?.consistent_snapshot||!obj.coverage.attachments_included||!Array.isArray(obj.meta)||obj.meta.filter(m=>m?.key==="device_install_id").length!==1||!obj.data||!Array.isArray(obj.attachments))bad();
 if(obj.part&&(obj.part.of!==1||obj.part.no!==1))throw Error('parts');
 if(Object.keys(obj.data).length!==ENTITY_STORES.length)bad();
 let count=0;
 for(const k of ENTITY_STORES)count+=mapRows(obj.data[k]).size;
 mapRows(obj.attachments);
 if(obj.part&&(obj.part.totals?.records!==count||obj.part.totals.attachments!==obj.attachments.length))bad();
 return obj
}
export async function readHealthBackup(file,password){
 if(!file||file.size>MAX_BACKUP_FILE||!password)throw Error('select');
 const bytes=new Uint8Array(await file.arrayBuffer());
 if(backupKind(bytes)!=='encrypted')throw Error('select');
 return checkShape(await decodeBackup(bytes,()=>password))
}
export function inspectRows(phone,backup=null){
 const changes=[],single=[],summary={same:0,format:0,content:0,backupOnly:0,phoneOnly:0};
 if(backup){
  checkShape(backup);
  const device=o=>o.meta?.find(m=>m.key==='device_install_id')?.value;
  if(typeof device(phone)!=='string'||!device(phone).trim()||device(phone)!==device(backup)||
    (backup.device_install_id!=null&&backup.device_install_id!==device(phone)))throw Error('device')
 }
 for(const k of ENTITY_STORES){
  const rows=phone.data[k],local=mapRows(rows),other=backup?backup.data[k]:plain(rows),index=mapRows(other);
  const preview=mergePreview(rows,other);
  summary.same+=preview.existing.length;
  for(const r of preview.conflict){
   const {r:current,n}=local.get(r.id);
   const kind=stableStringify(plain(current))===stableStringify(r)?'format':'content';
   const allow=['work_records','fuel_records','cash_records','expense_records','hakedis','slips','vehicles'].includes(k);
   const date=String(current.date||current.created_at||'').slice(0,10);
   changes.push({auditOnly:kind==='format'&&auditFormatOnly(k,current,r),store:k,n,b:index.get(r.id).n,kind,date:allow&&/^\d{4}-\d\d-\d\d$/.test(date)?date:'',fields:fields(r,current,allow)});
   summary[kind]++
  }
  for(const {id} of preview.new){summary.backupOnly++;single.push({store:k,side:'Yalnız yedekte',n:index.get(id).n})}
  for(const [id,{n}] of local)if(!index.has(id)){summary.phoneOnly++;single.push({store:k,side:'Yalnız telefonda',n})}
 }
 return {changes,single,summary}
}
const bytesHash=async bytes=>new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)).join(',');
export async function inspectFiles(snap,backup){
 const local=mapRows(snap.attachments),issues=[];
 let same=0,total=0;
 const drafts=snap.drafts.filter(d=>String(d.form).startsWith('pdf_history_file:')&&d.blob).length;
 if(!backup)return {drafts,count:local.size,issues,same:null};
 const saved=mapRows(backup.attachments);
 for(const [id,{r,n}] of saved){
  const {base64,...meta}=r;
  if(typeof base64!=='string')bad();
  const decoded=atob(base64);
  const data=new Uint8Array(decoded.length);
  for(let i=0;i<data.length;i++)data[i]=decoded.charCodeAt(i);
  total+=data.length;
  if(data.length!==meta.size)throw Error('file');
  const x=local.get(id);
  if(!x){issues.push('Yedek #'+n+' · Telefonda yok');continue}
  const {blob,...info}=x.r;
  if(!(blob instanceof Blob)||blob.size!==info.size||blob.size!==data.length||await bytesHash(data)!==await bytesHash(await blob.arrayBuffer()))issues.push('Ek #'+n+' · Dosya farklı veya okunamıyor');
  else if(stableStringify(plain(info))!==stableStringify(meta))issues.push('Ek #'+n+' · Ek bilgisi farklı');
  else same++
 }
 if(backup.part&&backup.part.totals.attachment_bytes!==total)throw Error('file');
 for(const [id,{n}] of local)if(!saved.has(id))issues.push('Telefon #'+n+' · Yedekte yok');
 return {drafts,count:local.size,issues,same}
}
const when=v=>Number.isFinite(Date.parse(v))?new Date(v).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul'}):'—';
function put(parent,tag,txt='',cls=''){
 const el=document.createElement(tag);el.className=cls;el.textContent=txt;parent.append(el);return el
}
function button(parent,txt,fn){
 const b=put(parent,'button',txt,'btn');b.type='button';b.onclick=fn;return b
}
function choice(parent,title,items,fn){
 const select=put(parent,'select');select.setAttribute('aria-label',title);
 items.forEach(([k,t])=>{put(select,'option',t).value=k});select.onchange=fn;return select
}
export function report(host,results,files,hasBackup){
 const {changes,single,summary:s}=results,seen=new Set();
 const grid=put(host,'div','','bh-grid');
 for(const [txt,num] of [['Çakışma',changes.filter(r=>!r.auditOnly).length],['Aynı',s.same],['Biçim farkı',s.format],['İçerik farkı',s.content]]){
  const cell=put(grid,'div',txt);put(cell,'b',num.toLocaleString('tr-TR'))
 }
 const auditCount=changes.filter(r=>r.auditOnly).length;
 if(auditCount)put(host,'p',auditCount+' işlem geçmişi satırında yalnızca tanımsız entity_id veya after.blob alanı eksik. Bu satırlar biçim listesinde gösterilir ve çakışma sayısına girmez.');
 put(host,'p',hasBackup?'Sıralar her kayıt türünde 1’den başlar. Biçim farkında JSON çıktıları aynı kalır.':'Telefon kayıtlarının bellekte yedeğe dönüşümü. Bu tarama geçmişteki yedekle karşılaştırma yapmaz.');
 put(host,'p',files.drafts+' PDF taslak dosyası tam yedeğin dışında. '+files.count+' kayıtlı ek.'+(files.same===null?'':' '+files.same+' ek aynı.'),'bh-info');
 if(files.issues.length||single.length){
  const more=put(host,'details');put(more,'summary',files.issues.length+' ek farkı · '+s.backupOnly+' yalnız yedekte · '+s.phoneOnly+' yalnız telefonda');
  for(const msg of files.issues)put(more,'p',msg);
  for(const x of single)put(more,'p',label(x.store)+' #'+x.n+' · '+x.side)
 }
 if(!changes.length){put(host,'strong','Ortak kayıtlarda çakışma yok.');return}
 const filters=put(host,'div','','bh-grid');
 const type=choice(filters,'Fark türü',[['all','Tüm farklar'],['format','Biçim'],['content','İçerik'],['todo','Bekleyenler']],draw);
 const store=choice(filters,'Kayıt türü',[['all','Tüm kayıtlar'],...[...new Set(changes.map(r=>r.store))].map(k=>[k,label(k)])],draw);
 const status=put(host,'p'),list=put(host,'div');
 function draw(){
  const items=changes.filter(r=>(store.value==='all'||store.value===r.store)&&(type.value==='all'||type.value===r.kind||type.value==='todo'&&!seen.has(r)));
  function refresh(){status.textContent=items.length+' satır · '+seen.size+' / '+changes.length+' incelendi'}
  refresh();list.replaceChildren();
  if(!items.length)put(list,'p','Bu seçimde fark yok.');
  for(const r of items){
   const card=put(list,'details'),head=put(card,'summary',label(r.store)+' #'+r.n);
   const badge=put(head,'span',r.kind==='format'?'Biçim':'İçerik',r.kind==='format'?'bh-format':'bh-content');
   put(card,'p',(r.date?r.date+' · ':'')+(hasBackup?'Yedek':'Bellekteki kopya')+' #'+r.b+' · Telefon #'+r.n);
   for(const f of r.fields){
    put(card,'strong',visible.has(f.key)?fieldLabels[f.key]:f.key);
    put(card,'p',(hasBackup?'Yedek':'Kopya')+' → Telefon');
    put(card,'p',f.a+' → '+f.b,'bh-info')
   }
   const mark=button(card,'',()=>{if(seen.has(r))seen.delete(r);else seen.add(r);if(type.value==='todo')draw();else{sync();refresh()}});
   function sync(){badge.textContent=(seen.has(r)?'✓ ':'')+(r.kind==='format'?'Biçim':'İçerik');mark.textContent=seen.has(r)?'İşareti kaldır':'İnceledim'}
   sync()
  }
 }
 draw();
 put(host,'small','İşaretler geçicidir. İnceleme hiçbir kaydı değiştirmez. Hassas değerler gizlenir.')
}
export function mountHealth(host,readSnapshot,canRead){
 host.classList.add('bh','card');
 host.innerHTML=`<h3>Yedek Sağlığı ve Çakışma Merkezi</h3>
 <small>Salt okunur · Şema 8 · Tek parçalı şifreli yedek</small>
 <button type="button" class="btn" data-probe>Biçim farklarını tara</button>
 <details data-pick><summary>Yedekle karşılaştır</summary>
 <label>Tam yedek<input type="file" data-file></label>
 <label>Yedek şifresi<input type="password" data-password autocomplete="off"></label>
 <button type="button" class="btn primary" data-run>Karşılaştır</button></details>
 <button type="button" class="btn" data-clear>Temizle</button><div data-results aria-live="polite"></div>`;
 const q=x=>host.querySelector(x),out=q('[data-results]'),pw=q('[data-password]'),file=q('[data-file]');
 let seq=0;
 function reset(){seq++;if(out.hasChildNodes())out.replaceChildren();pw.value='';file.value=''}
 async function run(mode){
  if(!canRead())return reset();
  const id=++seq;let password=pw.value;pw.value='';
  out.textContent='Kayıtlar okunuyor…';
  try{
   const backup=mode==='file'?await readHealthBackup(file.files[0],password):null;
   password='';if(seq!==id)return;
   if(!canRead())return reset();
   const snap=await readSnapshot(),obj=backup;
   if(seq!==id)return;
   if(!canRead())return reset();
   const rows=inspectRows(snap,obj);
   let checks;
   try { checks=await inspectFiles(snap,obj) }
   catch { checks={...await inspectFiles(snap,null),issues:['Ekler doğrulanamadı. Kayıt karşılaştırması ayrı gösteriliyor.']} }
   if(seq!==id)return;
   if(!canRead())return reset();
   const box=document.createElement('div');
   put(box,'p',(obj?'Yedek · '+when(obj.exported_at)+' / ':'')+'Tarama · '+when(snap.captured_at));
   const cursor=snap.meta?.find(m=>m.key==='central_mirror_cursor_v1')?.value;
   put(box,'small','Son yerel eşitleme sürümü · '+(Number.isSafeInteger(cursor?.revision)?cursor.revision:'Bilgi yok')+' · Merkez sorgulanmadı');
   report(box,rows,checks,!!obj);q('[data-pick]').open=false;out.replaceChildren(box)
  }catch(e){if(seq===id)out.textContent=({parts:'Tek parçalı tam yedek seçin.',format:'Şema, kayıt sayısı veya kimlikler geçersiz.',file:'Ek boyutları tutarsız.',device:'Kaynak cihaz farklı veya bilinmiyor.',select:'Şifreli .sahapro dosyasını seçip şifrenizi girin.'})[e.message]||'İnceleme tamamlanamadı. Dosyayı, şifreyi ve cihaz erişimini kontrol edin.'}
  finally{password=''}
 }
 q('[data-clear]').onclick=reset;q('[data-probe]').onclick=()=>run('probe');
 q('[data-run]').onclick=()=>run('file');
 file.onchange=()=>{seq++;out.replaceChildren();pw.value=''};
 return reset
}
