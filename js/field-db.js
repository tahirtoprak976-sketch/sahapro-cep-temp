import * as db from './db.js';
import {newRecord,nowISO,stableStringify,uuid} from './core.js';
import {transaction,savePayroll,savePayable} from './enterprise-db.js';
import {saveLeave,saveAttendance} from './personnel-legal/api.js';
import {saveMaintenanceReview} from './maintenance-review-db.js';
import {prepareAttachment} from './attachment-safety.js';
import {active,build,comparable,files,fingerprint,fresh,items,sourceKey,workSources} from './field-core.js';

const changed=()=>{throw Error('Kayıt veya fiyat değişti. Eşleşmeleri yeniden kontrol edin.');};
const historyWarning='Bu aktarımın yerel kaydı silinmiş veya değişmiş. Tekrar yazılmadı.';
const verify=(yes,message)=>{if(!yes)throw Error(message);};
export async function readData(r){
 const stores=[...workSources,'payables','suppliers','bank_accounts','izin_kayitlari','puantaj_kayitlari','personnel_events','payroll_entries','work_records','expense_records','maintenance_records','fuel_records','cash_records'];
 const d=Object.fromEntries(await Promise.all(stores.map(async store=>[store,await db.getAll(store)])));
 if(r?.kind==='cash'&&r.report_id){
   const receipt=await db.metaGet(key({group:'work',id:r.report_id}));
   if(receipt?.store==='work_records')d.linkedWorkId=receipt.record_id;
 }
 d.crane={first:await db.metaGet('crane_first_hour'),next:await db.metaGet('crane_next_hour')};
 return d;
}
export function duplicate(d,r,p){
 const f=p.fields;
 if(r.kind==='expense'){
  const same=comparable(d,r,Math.round(f.amount*100));
  verify(!same.length||(p.reason?.length>=8&&stableStringify(p.similar)===stableStringify(same)),
    'Benzer masrafları yeniden inceleyin.');
  return;
 }
 if(!['cash','work','fuel','expense','advance'].includes(r.kind))return;
 const match=(d[p.store]||[]).some(x=>{
  if(!active(x)||x.date!==f.date)return false;
  switch(r.kind){
   case 'advance':return x.kind==='Avans'&&x.personnel_id===f.personnel_id&&Number(x.amount)===f.amount;
   case 'cash':return x.customer_id===f.customer_id&&x.cash_type===f.cash_type&&Number(x.amount)===f.amount;
   case 'work':return !x.billing_only&&x.customer_id===f.customer_id&&x.site_id===f.site_id&&x.vehicle_id===f.vehicle_id&&x.unit===f.unit&&Number(x.quantity)===f.quantity&&x.work_type===f.work_type;
   case 'fuel':return x.vehicle_id===f.vehicle_id&&Number(x.liters)===f.liters;
  }
 });
 verify(!match,'Aynı günde benzer bir kayıt var. İkinci kez yazılmadı. Önce mevcut kaydı inceleyin.');
}
const key=(r)=>db.OP+sourceKey(r);
export async function receipt(r){
 const old=await db.metaGet(key(r));
 if(old)return old;
 if(r.kind==='expense'){
  const row=(await db.getAll('payables')).find(x=>x.request_id===sourceKey(r));
  if(row)return {store:'payables',record_id:row.id};
 }
 if(r.kind==='advance'){
  const row=(await db.getAll('payroll_entries')).find(x=>x.request_id===sourceKey(r));
  if(row)return {store:'payroll_entries',record_id:row.id};
 }
 return null;
}
const confirmLive=ok=>verify(ok(),'Yönetici oturumu veya ekran değişti. İşlemi yeniden açın.');
function stamp(t,op,store,id){
 t.put('meta',{key:db.OP+op.id,value:{store,record_id:id,hash:op.hash,at:nowISO()}});
}
async function insert(r,v,p,op,file,ok){
 const f=p.fields;
 confirmLive(ok);
 switch(r.kind){
 case 'work': {
   const record=await db.validateFields('work_records',f);
   return transaction([...workSources,'work_records','meta'],(d,t)=>{
     confirmLive(ok);
     if(d.meta.some(m=>m.key===key(r)))changed();
     d.crane={first:d.meta.find(m=>m.key==='crane_first_hour')?.value,next:d.meta.find(m=>m.key==='crane_next_hour')?.value};
     if(fingerprint(build(d,r,v))!==fingerprint(p))changed();
     duplicate(d,r,p);
     const w=newRecord(record);
     t.add(p.store,w);stamp(t,op,p.store,w.id);return w;
   });
 }
 case 'time':return saveAttendance(f,{source:op});
 case 'leave':return saveLeave(f,{source:op});
 case 'fault':return saveMaintenanceReview(f,file?[file]:[],op);
 case 'advance':return savePayroll(f,op.id);
 case 'receipt':{
   verify(file,'Fotoğraf alınamadı.');
   const blob=await prepareAttachment(file);
   const sha=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))].map(b=>b.toString(16).padStart(2,'0')).join('');
   return transaction([p.store,'attachments','meta'],(d,t)=>{
     confirmLive(ok);
     const target=fresh(d,p.store,p.dest);
     if(!target||stableStringify(target)!==p.stamp||d.meta.some(m=>m.key===key(r)))changed();
     verify(!d.attachments.some(a=>a.src_sha256===sha),'Bu görsel zaten kayıtlı. İkinci kopya eklenmedi.');
     t.add('attachments',{id:uuid(),record_type:files[p.store],record_id:p.dest,blob,name:'Saha.jpg',size:blob.size,type:blob.type,src_sha256:sha,kind:'photo',created_at:nowISO()});
     stamp(t,op,p.store,p.dest);return target;
   });
 }
 case 'expense':
   if(p.store==='payables'){
     const {creditItem}=await import('./esnaf.js');
     confirmLive(ok);
     return savePayable({date:f.date,due_date:f.date,party_type:'supplier',party_id:f.party_id,
       vehicle_id:f.vehicle_id,personnel_id:f.personnel_id,description:f.description,cost_category:f.category,
       document_no:'SAHA-'+r.id,...creditItem(f.category,f.amount,null)},op.id);
   }
   return db.saveNew(p.store,f,'Yöneticinin onayladığı saha bildirimi',{op});
 case 'cash':
   return db.saveCashEvent(f,{op,fieldReport:r.report_id});
 case 'fuel':
   return db.saveNew(p.store,f,'Yöneticinin onayladığı saha bildirimi',{op});
 default:throw Error('Kayıt türü doğrulanamadı.');
 }
}
export async function evidence(r,call){
 if(!r.photo)return null;
 const {jpeg}=await call({op:'evidence',request:r.id});
 const file=new File([Uint8Array.from(atob(jpeg),c=>c.charCodeAt(0))],'Saha.jpg',{type:'image/jpeg'});
 const bitmap=await createImageBitmap(file);bitmap.close();
 return file;
}
// A crash after the local commit can only resume the attachment and acknowledgement.
// No timeout releases a source to a second browser. The capability never enters backups.
export async function post({r,v,preview,call,ok}){
 const id=sourceKey(r),dbName=(await db.openDB()).name;
 verify(navigator.locks,'Güvenli aktarım için güncel Chrome kullanın.');
 return navigator.locks.request('solo-field:'+dbName,async()=>{
  confirmLive(ok);
  const current=items(await call({op:'inbox'})).find(x=>sourceKey(x)===id);
  verify(current?.state==='accepted'&&!current.done,'Bildirim onaylı değil veya zaten işlendi.');
  const old=await receipt(current);
  let p,op;
  if(!old){
    if(!preview||stableStringify(r)!==stableStringify(current))changed();
    const d=await readData(current);
    p=build(d,current,v);
    if(fingerprint(p)!==fingerprint(preview))changed();
    duplicate(d,current,p);
    op={id,hash:await db.opHash(p)};
  }
  const file=await evidence(current,call);
  const local='solo-field-token:'+dbName+':'+id;
  let token=localStorage.getItem(local);
  if(!token){
    verify(!current.held&&!old,'Bu bildirimin aktarımı başka bir oturumda başladı. İlk cihazda tamamlayın.');
    token=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
    localStorage.setItem(local,token);
  }
  const link={kind:r.group,source:r.id,token};
  confirmLive(ok);
  const grant=await call({op:'reserve',...link,...(r.kind==='cash'&&r.report_id?{report:r.report_id}:{})});
  verify(grant?.done===false,'Kaynak daha önce işlendi. Listeyi yenileyin.');
  if(!old){
    const latest=await readData(current);
    if(fingerprint(build(latest,current,v))!==fingerprint(p))changed();
    duplicate(latest,current,p);
    await insert(current,v,p,op,file,ok);
  }
  const saved=old||await receipt(current);
  verify(saved?.record_id,historyWarning);
  const row=await db.get(saved.store,saved.record_id);
  verify(active(row),historyWarning);
  if(file&&['expense','fuel'].includes(r.kind))await db.addAttachment(saved.store==='payables'?'payable':files[saved.store],row.id,file);
  confirmLive(ok);
  for(const slip of current.slips||[]){
    const image=await evidence({id:slip.id,photo:true},call);
    confirmLive(ok);
    await db.addAttachment('work',row.id,new File([image],'Is-Fisi-'+slip.id+'.jpg',{type:image.type}));
  }
  confirmLive(ok);
  const ack=await call({op:'finish',...link});
  verify(ack?.done===true,'Yerel kayıt var. Aktarım durumunu yeniden doğrulayın.');
  localStorage.removeItem(local);
  return saved;
 });
}
