// Field notices are declarations only. Never derive cash from price or quantity.
export const units=['Sefer','Saat','Adet','Yevmiye','Ton','m³'];
export const whole=unit=>['Sefer','Adet'].includes(unit);
export const money=kurus=>(kurus/100).toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2})+' TL';
export function parseKurus(raw){
  const m=/^(\d{1,9})(?:[,.](\d{1,2}))?$/.exec(raw.trim());
  return m?Number(m[1])*100+Number((m[2]||'').padEnd(2,'0')):0;
}
export function cashLabel(n){
  return money(n.kurus)+' · '+(n.custody==='reported'?'Kasaya teslim bildirildi. SOLO’da teslimi kontrol edin.':'Personelde');
}
class CashInput extends Error {name='CashInput';}
export function setupWorkCash(form,enabled,proposed){
  const {cashBox,tookCash,cashFields,paidBy,cashAmount,position,cashConfirmed}=form.elements;
  const hint=document.getElementById('cashHint');
  const confirm=document.getElementById('cashProof');
  cashBox.hidden=cashBox.disabled=!enabled;
  paidBy.closest('label').hidden=paidBy.disabled=proposed;
  tookCash.value='no';
  function update(){
    const yes=tookCash.value==='yes';
    cashFields.hidden=cashFields.disabled=!yes;
    if(!yes){paidBy.value=cashAmount.value='';for(const radio of position)radio.checked=false;}
    cashConfirmed.checked=false;
    const amount=parseKurus(cashAmount.value);
    confirm.textContent=amount?money(amount)+' nakit aldım.':'Parayı elden aldım.';
    hint.textContent=position.value==='reported'?'Yönetici teslimi doğrulayana kadar para senin üzerinde izlenir.':
      'İş ve tahsilat birlikte gönderilir. İnternet gerekir.';
  }
  form.oninput=e=>{
    document.getElementById('error').textContent='';
    if(['party','workCustomer','customerSearch','place','workSite'].includes(e.target.name)){
      cashAmount.value='';
      for(const radio of position)radio.checked=false;
    }
    if(e.target!==cashConfirmed)update();
  };
  update();
  return (body,online)=>{
    if(!enabled||tookCash.value!=='yes')return;
    if(!online||!navigator.onLine)throw new CashInput('İş ve nakit birlikte gönderilemedi. İnternet bağlantını kontrol et.');
    const payer=proposed?body.proposal.customer:paidBy.value.trim();
    const kurus=parseKurus(cashAmount.value);
    if(!kurus)throw new CashInput('Elden aldığın tutarı binlik ayırmadan yaz. Örnek 2500,50 TL.');
    if(payer.length<2||payer.length>90)throw new CashInput('Ödeyen adını kontrol et.');
    if(!position.value||!cashConfirmed.checked)throw new CashInput('Paranın nerede olduğunu seç ve tutarı onayla.');
    body.cash={payer,kurus,custody:position.value,received:true};
  };
}
