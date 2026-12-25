import {profile} from './izibiz-rates.js';
import {calcHakedisTotals, isActive, toKurus} from './core.js';
import {claimWorkResolution, hakedisLedgerAmounts} from './hakedis-finance.js';
import {claimCorrections} from './hakedis-review.js';
import {WITHHOLDING,uninvoicedWorks} from './invoice-core.js';

// Isolated test dataset. Do not open IndexedDB or accept a database dump in the runner.
export function sample(kind) {
  const spec=profile(kind);
  if (!spec&&!['EF','EA','EF3'].includes(kind)) throw Error('Belge türü');
  const id='test-'+kind, date='2026-12-25', customer_id='demo-'+kind;
  const freight=!!spec;
  const totals=calcHakedisTotals((freight?['Sefer']:['Sefer','Saat']).map((unit,i)=>({
    work_record_id:id+'-'+i,unit,quantity:i?1.5:(kind==='EF3'?3:2),unit_price:i?3000:10000,
    kdv_rate:20,kdv_included:false,work_type:i?'JCB':freight?spec.name:'Hafriyat',customer_id,date
  })));
  const h={id,customer_id,status:'Kesinleşti',items:totals.lines,date_from:date,date_to:date,
    subtotal:totals.subtotal,kdv_total:totals.kdv,grand_total:totals.grand};
  if(freight) h.tevkifat={code:spec.code,rate:spec.n+'/10'};
  return {hakedis:[h],customers:[{id:customer_id}],work_records:h.items.map(it=>({
    ...it,id:it.work_record_id,price_snapshot:{...it,locked:true}
  })),cari_movements:[{type:'Hakedis',ref_id:id,amount:totals.grand,customer_id}]};
}

export function withholdingKurus(vat,rate) {
  if(!Number.isSafeInteger(vat)||vat<0||!['3/10','10/10',...WITHHOLDING].includes(rate))throw Error('KDV veya oran');
  if(rate==='Yok')return 0;
  return Number((BigInt(vat)*BigInt(rate.split('/')[0])+5n)/10n);
}

export function prepare(d,id) {
  const h=d.hakedis.find(x=>x.id===id);
  const movements=d.cari_movements.filter(isActive);
  const m=movements.find(x=>x.type==='Hakedis' && x.ref_id===id);
  if (!h?.items?.length || !isActive(h) || h.active===false || h.status!=='Kesinleşti' ||
      h.invoice_no || h.withholding || claimCorrections(d,id).length ||
      !d.customers.some(c=>isActive(c)&&c.id===h.customer_id&&!c.internal) ||
      !m || !hakedisLedgerAmounts(d.hakedis,movements,m)) throw Error('Hakediş veya cari uyuşmazlığı');
  const pending=uninvoicedWorks(d,{customerId:h.customer_id,to:h.date_to});
  const spec=profile(id.replace(/^test-/,''));
  const lines=h.items.map(item=>{
    const matches=pending.filter(x=>x.id===item.work_record_id);
    if(!(spec?[spec.name]:['Hafriyat','JCB']).includes(item.work_type) || matches.length!==1 || claimWorkResolution(d,matches[0]).claim?.id!==id ||
       !['Sefer','Saat'].includes(item.unit) || item.kdv_rate!==20 || item.amount<=0 ||
       item.formula==='CRANE_FIRST_HOUR') throw Error('İş veya fiyat teyidi gerekli');
    return {unit:item.unit,quantity:item.quantity,net:toKurus(item.amount),vat:toKurus(item.kdv)};
  });
  const doc={id,lines,total:toKurus(h.grand_total)};
  if(h.tevkifat!=null){
    const {code,rate}=h.tevkifat;
    if(!spec||code!==spec.code||rate!==spec.n+'/10'||h.items.some(l=>l.work_type!==spec.name||l.unit!=='Sefer'))
      throw Error('Tevkifat kodu, oranı veya hizmet uyuşmuyor');
    const withheld=lines.reduce((a,l)=>a+withholdingKurus(l.vat,rate),0);
    if(!Number.isSafeInteger(withheld)||withheld<=0) throw Error('Tevkifat tutarı');
    doc.tax={code,rate,withheld,payable:doc.total-withheld};
  } else if(spec) throw Error('Test profili eksik');
  return doc;
}

// Only reached in a local test build. The result files never enter the SOLO ledger.
export async function showTest(root,header) {
  const tl=n=>(n/100).toLocaleString('tr-TR',{style:'currency',currency:'TRY'});
  root.innerHTML=header+`<p>Deneme verileri · Cari hareketler yalnızca test kopyasına işlenir. Gönderim yerel test aracıyla yapılır.</p>
    <div data-claims></div><a class="btn block" href="#/fatura">Faturalanacaklara dön</a>`;
  let rows=[];
  try{
    const res=await fetch('./tools/izibiz/solo-test-state/phase4.result.json',{cache:'no-store',redirect:'error'});
    if(!res.ok)throw Error();
    rows=await res.json();
    if(!Array.isArray(rows)||rows.length!==12||new Set(rows.map(r=>r.kind)).size!==12)throw Error();
  }catch{
    root.querySelector('[data-claims]').textContent='Güncel iptal ve iade kontrolü gerekli.';
    return;
  }
  for(const r of rows){
    const kind=r.kind;
    if(!/^(EA|EF)(T|3|[68]\d\d)?$/.test(kind))throw Error('Test profili');
    const doc=prepare(sample(kind),'test-'+kind);
    const card=document.createElement('section');
    card.className='card';
    card.innerHTML=`<b>${kind.startsWith('EA')?'e-Arşiv':'e-Fatura'} · ${doc.id}</b>
      ${doc.lines.map(l=>`<p>${l.quantity} ${l.unit} · ${tl(l.net)} + ${tl(l.vat)} KDV</p>`).join('')}
      <p>KDV dahil ${tl(doc.total)}</p>
      ${doc.tax?'<p>Tevkifat '+doc.tax.code+' · '+doc.tax.rate+' · −'+tl(doc.tax.withheld)+'</p>':''}
      <p><b>Ödenecek ${tl(doc.tax?.payable??doc.total)}</b></p><button class="btn" type="button">Test sonucunu kontrol et</button><p role="status"></p>`;
    root.querySelector('[data-claims]').append(card);
    card.querySelector('button').onclick=async()=>{
      const out=card.querySelector('[role=status]');
      const base='./tools/izibiz/solo-test-state/';
      try {
        const payable=doc.tax?.payable??doc.total;
        const returned=['IADE','TEVKIFATIADE'].includes(r.action);
        const partial=r.action==='PARTIAL';
        const amount=partial?r.before-r.after:0;
        if(partial&&(!Number.isSafeInteger(amount)||amount<=0||amount>=payable||!Array.isArray(r.units)||
           r.units.length!==doc.lines.length||r.units.some((q,i)=>!Number.isSafeInteger(q)||q<0||q>doc.lines[i].quantity*1000)))throw Error();
        if(r.before!==payable||!['SALE','CANCEL','IADE','TEVKIFATIADE','PARTIAL'].includes(r.action)||
           r.after!==(returned?0:r.action==='CANCEL'?doc.total:payable-amount)||
           !/^(SAT|SFT)\d{13}$/.test(r.no))throw Error();
        const label={PARTIAL:'Kısmi iade · '+tl(amount)+' · '+(r.units||[]).map((q,i)=>(q/1000).toLocaleString('tr-TR')+' '+doc.lines[i].unit).join(', '),SALE:'Doğrulandı',CANCEL:'İptal · hakediş korundu',IADE:'Tam iade',TEVKIFATIADE:'Tevkifatlı tam iade'};
        out.textContent=(r.approval==='APPROVED'?'Simüle edilmiş dış onay · ':'')+label[r.action]+' · '+r.no+' · Test cari alacağı '+tl(r.after)+' ';
        out.style.overflowWrap='anywhere';
        for(const prefix of partial?['','P']:returned?['','R']:[''])for(const ext of ['xml','pdf']) {
          const a=document.createElement('a');
          a.href=base+prefix+kind+'.'+ext;
          a.download=(prefix?r.returned:r.no)+'.'+ext;
          a.textContent=(prefix?'İade ':'')+ext.toUpperCase()+' ';
          out.append(a);
        }
      } catch {out.textContent='Doğrulanmış yerel test sonucu bulunamadı.'}
    };
  }
}
