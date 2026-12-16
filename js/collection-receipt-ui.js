// Original receipts stay in IndexedDB drafts. Restoring never restores approval.
import {esc,toast} from './ui.js';
import {attachmentHTML} from './attachment-ui.js';
import {collectionReceiptKey,prepareCollectionReceipt,validTRIban} from './collection-receipt-core.js';
const inputs=['date','customer','amount','method','bank','personnel'];
const values=card=>Object.fromEntries(inputs.map(k=>[k,card.querySelector(`[name="${k}"]`)?.value||'']));
export function selectedCollectionReceipt(card,files=[]){const n=Number(card.querySelector('[name=receipt_photo]')?.value??-1);return Number.isInteger(n)&&n>=0?files[n]||null:null;}
export async function mountReceiptResumes(ctx,resume){
 const rows=(await ctx.db.getAll('drafts')).filter(r=>r.form?.startsWith(collectionReceiptKey+':'));
 if(!rows.length)return;
 const box=document.createElement('section');box.className='card';box.dataset.receiptResumes='';box.innerHTML='<b>Bekleyen dekont taslakları</b><p class="small">Dosya ve alanlar telefonda saklıdır. Yeniden açmak para kaydetmez.</p>';
 for(const row of rows){const b=document.createElement('button');b.className='btn block';b.dataset.receiptResume=row.form;b.textContent=(row.values?.file?.name||'Dekont')+' · taslağa dön';b.onclick=()=>resume(row.values);box.append(b);}
 ctx.root.querySelector('[data-out]').before(box);
}
export async function clearCollectionReceiptDraft(db,root,key){
 if(!key)return;await db.draftClear(key);
 const box=root.querySelector('[data-receipt-resumes]');if(!box)return;
 for(const b of box.querySelectorAll('[data-receipt-resume]'))if(b.dataset.receiptResume===key)b.remove();
 if(!box.querySelector('[data-receipt-resume]'))box.remove();
}
export async function mountCollectionReceipts(ctx,out,v,files=[],message=''){
 for(const card of out.querySelectorAll('[data-kind=collection]')){
  const row=v.collections[Number(card.dataset.i)];if(row.driver_entry_id)continue;
  const box=document.createElement('section');box.dataset.collectionReceipt='';box.innerHTML=`<label>Dekont eki</label><select name="receipt_photo"><option value="-1">— dekont seçilmedi —</option>${files.map((f,i)=>`<option value="${i}" ${(row.photo===i||(row.photo==null&&files.length===1&&v.collections.length===1))?'selected':''}>${esc(f.name||('Dosya '+(i+1)))}</option>`).join('')}</select><div data-receipt-preview></div><p class="small" data-receipt-state></p><button type="button" class="btn sm" data-bank-refresh>Hesapları yenile</button> <button type="button" class="btn sm" data-bank-add>Banka hesabı ekle</button><div data-bank-form></div>`;card.append(box);
  let draftKey=null,chain=Promise.resolve();
  const state=box.querySelector('[data-receipt-state]');
  const persist=()=>{chain=chain.catch(()=>{}).then(async()=>{if(!card.isConnected||v._done)return;const file=selectedCollectionReceipt(card,files);if(!file)return;const safe=await prepareCollectionReceipt(file);draftKey=collectionReceiptKey+':'+safe.hash;card.dataset.receiptDraft=draftKey;await ctx.db.draftSave(draftKey,{file:safe.blob,name:safe.name,message,photoText:v.photoTexts?.[Number(box.querySelector('select').value)]||'',fields:values(card),row:{new_customer:row.new_customer||null},updated_at:new Date().toISOString()});state.textContent='Dekont ve alanlar taslakta saklandı. Henüz tahsilat kaydedilmedi.';});return chain.catch(e=>{state.textContent='Taslak saklanamadı: '+e.message;});};
  card.receiptFlush=persist;
  const preview=async()=>{const f=selectedCollectionReceipt(card,files),target=box.querySelector('[data-receipt-preview]');target.innerHTML=f?await attachmentHTML({blob:f,name:f.name,type:f.type,size:f.size}):'';await persist();};
  card.addEventListener('input',()=>void persist());card.addEventListener('change',()=>void persist());
  box.querySelector('select').onchange=()=>{card.querySelector('[data-pick]').checked=false;void preview();};
  const refresh=async(id)=>{const sel=card.querySelector('[name=bank]'),old=id||sel.value,banks=(await ctx.db.getAll('bank_accounts')).filter(b=>!b.deleted_at&&b.active!==false);sel.innerHTML='<option value="">— seçin —</option>'+banks.map(b=>`<option value="${esc(b.id)}">${esc(b.name||b.bank_name||'Banka')}</option>`).join('');sel.value=banks.some(b=>b.id===old)?old:'';sel.dispatchEvent(new Event('change',{bubbles:true}));if(!banks.length)state.textContent='Kayıtlı banka hesabı yok. Şirketinizin alıcı hesabını ekleyin; gönderenin hesabını eklemeyin.';};
  box.querySelector('[data-bank-refresh]').onclick=()=>refresh().catch(e=>toast(e.message,'err'));
  box.querySelector('[data-bank-add]').onclick=()=>{const panel=box.querySelector('[data-bank-form]');panel.innerHTML=`<p class="small">Şirketin alıcı hesabı. Hesap açmak tahsilat kaydetmez. Açılış bakiyesi dekonttan çıkarılmaz.</p><div class="field"><label>Hesap adı</label><input data-bname></div><div class="field"><label>Alıcı IBAN (isteğe bağlı)</label><input data-biban value="${esc(row.receipt_iban||'')}"></div><div class="field"><label>Açılış tarihi</label><input type="date" data-bdate value="${esc(card.querySelector('[name=date]').value)}"></div><div class="field"><label>Açılış bakiyesi (₺, sıfırsa 0 yazın)</label><input type="number" step="0.01" data-bbalance></div><button type="button" class="btn" data-bsave>Hesabı kaydet</button><button type="button" class="btn" data-bcancel>Vazgeç</button><p data-berror></p>`;
   const key=crypto.randomUUID();panel.querySelector('[data-bcancel]').onclick=()=>panel.replaceChildren();panel.querySelector('[data-bsave]').onclick=async()=>{const button=panel.querySelector('[data-bsave]');button.disabled=true;try{if(!card.isConnected||document.visibilityState==='hidden')throw Error('Hesabı açık ekrandan kaydedin.');const iban=panel.querySelector('[data-biban]').value.trim(),balance=panel.querySelector('[data-bbalance]').value;if(iban&&!validTRIban(iban))throw Error('Alıcı IBAN geçerli bir TR IBAN olmalı.');if(!balance.trim()||!Number.isFinite(Number(balance)))throw Error('Açılış bakiyesini açıkça yazın.');const {saveBank}=await import('./enterprise-db.js');const bank=await saveBank({name:panel.querySelector('[data-bname]').value,iban:iban?validTRIban(iban):'',opening_date:panel.querySelector('[data-bdate]').value,opening_balance:Number(balance)},key);await refresh(bank.id);panel.replaceChildren();await persist();}catch(e){panel.querySelector('[data-berror]').textContent=e.message;}finally{button.disabled=false;}};
  };
  await preview();
  if(selectedCollectionReceipt(card,files)){const details=card.querySelector('[data-record-details]');if(details)details.open=true;}
 }
}
