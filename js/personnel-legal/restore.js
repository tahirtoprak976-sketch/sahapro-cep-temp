import {legalDate,LEAVE_TYPES,attendanceHours} from './core.js';
import {active,error} from './workflow.js';
// The attachment digest alone cannot establish who owns a receipt.
export function validateVaultLinks(data) {
 const seen=new Set();
 for(const row of (data.documents||[]).filter(x=>x.personnel_vault&&!x.voids)){
  const link=row.linked;
  const fail=()=>error('RESTORE_VAULT','Özlük belgesi bağlantısı, personel veya banka hareketi doğrulanamadı');
  if(!link && row.category!=='Banka dekontu')continue;
  if(!link?.id||!['payroll_entries','custody_records'].includes(link.store))fail();
  const records=(data[link.store]||[]).filter(r=>r.id===link.id);
  if(records.length!==1||records[0].personnel_id!==row.owner_id)fail();
  const cancelled=(data.documents||[]).some(x=>x.personnel_vault&&x.voids===row.id&&x.owner_id===row.owner_id);
  const pay=records[0];
  if(!cancelled&&!active(pay))fail();
  if(link.store==='payroll_entries'&&!cancelled){
   if(seen.has(link.id))fail();
   seen.add(link.id);
  }
  if(row.category!=='Banka dekontu')continue;
  if(link.store!=='payroll_entries'||!['Ücret Ödemesi','Avans'].includes(pay.kind)||
     pay.method!=='Banka'||!pay.bank_movement_id||!pay.bank_account_id||
     !(data.bank_accounts||[]).some(a=>a.id===pay.bank_account_id))fail();
  const moves=(data.bank_movements||[]).filter(m=>m.source_store===link.store&&m.source_id===pay.id&&(cancelled?m.id===pay.bank_movement_id:active(m)));
  const m=moves[0];
  if(moves.length!==1||m.id!==pay.bank_movement_id||m.bank_account_id!==pay.bank_account_id||
     m.direction!=='OUT'||m.amount!==pay.amount||!(m.amount>0)||m.date!==pay.date)fail();
 }
}
// Read-only validation; never repairs or assigns a year to a historical record.
export async function validatePersonnelRestore(data,attachments,{pendingParts=false}={}){
 validateVaultLinks(data);
 const people=new Set((data.personnel||[]).filter(p=>!p.deleted_at).map(p=>p.id));
 const originals=new Map(attachments.map(a=>[a.id,a]));
 for(const r of (data.documents||[]).filter(x=>x.personnel_vault)){
  if(r.owner_type!=='personnel'||!people.has(r.owner_id)||r.personnel_id!==r.owner_id)error('RESTORE_VAULT','Özlük dosyası sahibi geçersiz');
  if(r.voids){
   if(!r.void_reason?.trim()||!data.documents.some(x=>x.id===r.voids&&x.personnel_vault&&!x.voids&&x.owner_id===r.owner_id))error('RESTORE_VAULT','İptal kaynağı eksik');
   continue;
  }
  const a=originals.get(r.vault_attachment);
  if(!a&&pendingParts)continue;
  if(!a?.blob||a.record_type!=='document'||a.record_id!==r.id||a.kind!=='personnel_encrypted'||await a.blob.slice(0,5).text()!=='SPBK1')error('RESTORE_VAULT','Şifreli özlük eki eksik veya hatalı');
  const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await a.blob.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('');
  if(h!==r.vault_sha256)error('RESTORE_VAULT','Özlük eki özeti uyuşmuyor');
 }
 const periods=new Map();for(const r of (data.puantaj_kayitlari||[]).filter(active)){const key=r.personelId+':'+String(r.tarih).slice(0,7),status=periods.get(key);if(status&&status!==r.donemKilitDurumu)error('RESTORE_LEGAL','Aynı dönemde açık ve imzalı kapalı kayıt birleştirilemez');periods.set(key,r.donemKilitDurumu);}
 for(const name of ['izin_kayitlari','puantaj_kayitlari'])for(const row of data[name]||[]){
  if(!row.id||!people.has(row.personelId))error('RESTORE_LEGAL','İzin/puantaj kaydının personeli eksik');
  if(name==='izin_kayitlari'){
   if(['ret','iptal'].includes(row.planDurumu)&&(row.active!==false||row.deleted_at||row.belgeDurumu!=='imza_bekliyor'))error('RESTORE_LEGAL','Ret veya iptal kararı etkin ya da imzalı olamaz');
   if(row.planDurumu==='donus'&&!active(row))error('RESTORE_LEGAL','İşe dönüş kullanılmış izni geçersiz kılamaz');
   if(['ret','iptal','donus'].includes(row.planDurumu)&&(!row.kararGerekcesi?.trim()||!row.kararTarihi||!['imza_bekliyor','imzali_arsiv'].includes(row.belgeDurumu)))error('RESTORE_LEGAL','İzin kararı eksik');
   legalDate(row.baslangicTarihi);legalDate(row.bitisTarihi);legalDate(row.isbasiTarihi);
   if(!LEAVE_TYPES.includes(row.izinTuru)||row.bitisTarihi<row.baslangicTarihi||row.isbasiTarihi<=row.bitisTarihi||!['taslak','onayli','fiili','ret','iptal','donus'].includes(row.planDurumu)||!['imza_bekliyor','imzali_arsiv'].includes(row.belgeDurumu)||typeof row.dusulenIsGunu!=='number'||!Number.isFinite(row.dusulenIsGunu)||row.dusulenIsGunu<0)error('RESTORE_LEGAL','İzin yedeğinin tarih/tür/durum/gün hesabı geçersiz');
   if(row.izinTuru==='yillik'&&(!Array.isArray(row.hesapTakvimi)||row.hesapTakvimi.reduce((n,x)=>n+x.charged,0)!==row.dusulenIsGunu))error('RESTORE_LEGAL','İzin yedeğinde gün dökümü yok veya tutarsız');
  }else{
   legalDate(row.tarih);const h=attendanceHours(row,{overnight:row.geceYarisiAsiyor,breakConfirmed:row.molaDogrulandi});
   if(!h.confirmed||h.fiiliCalismaSaati!==row.fiiliCalismaSaati||!['acik','imzali_kapali'].includes(row.donemKilitDurumu))error('RESTORE_LEGAL','Puantaj yedeğinde fiilî saat/durum tutarsız');
  }
  if(row.belgeDurumu==='imzali_arsiv'||row.donemKilitDurumu==='imzali_kapali'){
   const ref=row.imzaliBelgeData,a=originals.get(ref?.attachmentId);
   if(!ref||!/^([a-f0-9]{64})$/i.test(ref.sha256??''))error('RESTORE_SIGNATURE','İmzalı kayıt belge özeti eksik');
   if(!a){if(pendingParts)continue;error('RESTORE_SIGNATURE','İmzalı orijinal belge yedekte yok; ekleri içeren yedek kullanın');}
   const expectedType=name==='izin_kayitlari'?'izin_kaydi':'puantaj_donemi',expectedId=name==='izin_kayitlari'?row.id:row.personelId+':'+row.tarih.slice(0,7);
   if(a.record_type!==expectedType||a.record_id!==expectedId||!a.blob)error('RESTORE_SIGNATURE','İmzalı belge başka kayda bağlı');
   const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await a.blob.arrayBuffer()))].map(n=>n.toString(16).padStart(2,'0')).join('');
   if(hash!==ref.sha256)error('RESTORE_SIGNATURE','İmzalı orijinal belge özeti uyuşmuyor');
  }
 }
 for(const row of (data.documents||[]).filter(r=>r.legal_leave_ack)){
  const leave=(data.izin_kayitlari||[]).find(r=>r.id===row.legal_leave_id),ref=row.imzaliBelgeData,a=originals.get(ref?.attachmentId);
  if(!leave||leave.belgeDurumu!=='imzali_arsiv'||leave.imzaliBelgeData?.documentPurpose!=='talep'||row.legal_source_revision!==leave.rev||row.owner_id!==leave.personelId||legalDate(row.date)<leave.bitisTarihi||!/^([a-f0-9]{64})$/i.test(ref?.sha256??''))error('RESTORE_SIGNATURE','Kullanım mutabakatının kaynak izni/tarihi/özeti tutarsız');
  if(!a){if(pendingParts)continue;error('RESTORE_SIGNATURE','Kullanım mutabakatının orijinali eksik');}
  if(a.record_type!=='legal_leave_ack'||a.record_id!==row.id||!a.blob)error('RESTORE_SIGNATURE','Mutabakat dosyası başka kayda bağlı');
  const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await a.blob.arrayBuffer()))].map(n=>n.toString(16).padStart(2,'0')).join('');
  if(hash!==ref.sha256)error('RESTORE_SIGNATURE','Kullanım mutabakatı dosya özeti uyuşmuyor');
 }
 return true;
}
