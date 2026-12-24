// Owner review UI candidate; not mounted in the production application.
// The supplied controller must still perform trusted owner grant issuance,
// local reauthentication and source/head revalidation; this checkbox is not a grant.
export function mountRecoveryReview(host,{binding,review,controller,pending=false}){
 if(!host?.ownerDocument||!binding||!controller?.start||!controller?.checkPending)throw Error('RECOVERY_UI_CONFIG');
 const d=host.ownerDocument,section=d.createElement('section');section.dataset.recoveryReview='';host.append(section);
 function el(tag,text,parent=section){const n=d.createElement(tag);n.textContent=text;parent.append(n);return n;}
 el('h2','Merkezi eşitleme kurtarma');
 el('p','Bu işlem yalnızca merkezi kopyayı ileri taşır. Telefona eski kayıt yüklenmez.');
 const kinds=['added','changed','missing'],labels={added:'Yeni',changed:'Değişen',missing:'Eksik'};
 const groups=[['Kayıt',review?.records],['Dosya',review?.files]];
 const valid=review?.status==='OWNER_REVIEW_REQUIRED'&&review.can_write===false&&Number.isSafeInteger(review.from_revision)&&Number.isSafeInteger(review.base_revision)&&review.from_revision<review.base_revision&&groups.every(([,g])=>g&&kinds.every(k=>Array.isArray(g[k]))&&g.missing.length===0);
 if(Number.isSafeInteger(review?.from_revision)&&Number.isSafeInteger(review?.base_revision))el('p','Telefon revizyonu: '+review.from_revision+' · Merkez revizyonu: '+review.base_revision);
 for(const [label,g] of groups){
  if(!g||!kinds.every(k=>Array.isArray(g[k])))continue;
  el('h3',label+' karşılaştırması');
  for(const k of kinds){const entries=g[k];el('p',labels[k]+': '+entries.length);
   if(!entries.length)continue;
   const detail=el('details','');el('summary',label+' / '+labels[k]+' kimlik ve özetleri',detail);
   const ul=el('ul','',detail);for(const item of entries){const line=typeof item==='string'?item:item?.key+' · '+item?.before+' → '+item?.after+(item?.before_metadata?' · üst veri '+item.before_metadata+' → '+item.after_metadata:'');el('li',line,ul);}
  }
 }
 el('p','Kimlik ve özetler veri bütünlüğünü gösterir; değişen tutar ve kayıt içeriklerinin yetkili işletme incelemesi ayrıca gerekir. Bu ekran tek başına sunucu yetkisi vermez.');
 const label=el('label',''),checkbox=d.createElement('input');checkbox.type='checkbox';checkbox.disabled=!valid;label.append(checkbox,d.createTextNode(' Yetkili karşılaştırmayı inceledim ve bu kaynak için kurtarmayı istiyorum.'));
 const approve=el('button','Kurtarmayı başlat'),check=el('button','Bekleyen makbuzu kontrol et'),cancel=el('button','Tamamlanmamış aktarımı iptal et'),status=el('p',valid?'Yetkili onay bekleniyor.':'Kurtarma engellendi; kayıtlar korunuyor.');
 approve.type=check.type=cancel.type='button';cancel.hidden=!pending||typeof controller.cancelPending!=='function';approve.disabled=true;status.setAttribute('role','status');
 let busy=false,used=false;
 const refresh=()=>{checkbox.disabled=busy||used||!valid;approve.disabled=busy||used||!valid||!checkbox.checked;check.disabled=busy;cancel.disabled=busy;};
 checkbox.addEventListener('change',refresh);
 approve.addEventListener('click',async()=>{
  if(approve.disabled||busy)return;busy=true;used=true;refresh();status.textContent='Yetkili onay ve doğrulama yapılıyor.';
  try{const result=await controller.start(binding,review);status.textContent=result?.status?.state==='verified'?'Makbuz doğrulandı. Merkezi revizyon: '+result.cursor.revision:'Kesin doğrulama alınmadı.';}
  catch{status.textContent='İşlem kesinleşmedi. Bekleyen makbuzu kontrol edin veya yetkili incelemeye dönün.';}
  finally{busy=false;refresh();}
 });
 check.addEventListener('click',async()=>{
  if(busy)return;busy=true;refresh();status.textContent='Makbuz kontrol ediliyor.';
  try{const result=await controller.checkPending(binding);if(result?.status?.state==='verified'||result?.state==='none')cancel.hidden=true;status.textContent=result?.status?.state==='verified'?'Makbuz doğrulandı. Merkezi revizyon: '+result.cursor.revision:result?.state==='none'?'Bekleyen işlem yok.':'Kesin makbuz alınmadı.';}
  catch{status.textContent='Makbuz doğrulanmadı. Kayıtlar korunuyor.';}
  finally{busy=false;refresh();}
 });
 cancel.addEventListener('click',async()=>{
  if(busy||cancel.hidden||!d.defaultView.confirm('Yalnızca tamamlanmamış aktarım iptal edilecek. İş kayıtları ve doğrulanmış merkezi kopya silinmez. Devam edilsin mi?'))return;
  busy=true;refresh();try{const result=await controller.cancelPending(binding);if(result?.state==='cancelled'){cancel.hidden=true;status.textContent='Aktarım iptal edildi. Yeni karşılaştırma yapın.';}else status.textContent='İptal doğrulanmadı.';}catch{status.textContent='İptal doğrulanmadı. Aktarım tamamlanmış olabilir; makbuzu kontrol edin.';}finally{busy=false;refresh();}
 });
 return section;
}
