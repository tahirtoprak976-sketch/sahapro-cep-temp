import {appbar,esc,fmtTL,trDate,notice} from './ui.js';
import {todayStr,normKey} from './core.js';
import {fleetProfit,fleetTotals,profitPeriod,costNames} from './fleet-profit-core.js';
import {watchRecords} from './record-refresh.js';

const money=n=>fmtTL(n)+' ₺';
const num=n=>n.toLocaleString('tr-TR',{maximumFractionDigits:3});
const line=(title,value)=>`<div class="cp-line"><span>${title}</span><b>${value}</b></div>`;
const key=s=>normKey(s).replace(/\s/g,'');
const status=r=>!r.active?'idle':r.issues.length?'check':r.result<0?'negative':'ready';
const titles={idle:'Hareket yok',check:'Kontrol gerekli',negative:'Eksi fark',ready:'Hesaplandı'};
const ranges={month:'Bu ay',last:'Geçen ay',rolling:'Son 30 gün',year:'Bu yıl',custom:'Tarih seç'};
const filters={all:'Tüm araçlar',check:'Kontrol gerekli',negative:'Eksi fark',ready:'Hesaplananlar',idle:'Hareket yok'};

function summary(rows,m,scope){
  const t=fleetTotals(rows);
  const excluded=m.outside||m.orphanJobs?`Araçla eşleşmeyen ${m.orphanJobs} iş ve ${m.outside} maliyet satırı hariç.`:'';
  return `<section class="cp-hero">
    <div class="cp-line"><strong>Dönem katkısı</strong><span>${trDate(scope.from)} – ${trDate(scope.to)}</span></div>
    <div data-closing>${t.review?t.review+' araçta eksik bilgi':t.result==null?'Hareket yok':money(t.result)}</div>
    <div class="cp-split"><div>Bilinen iş değeri<b>${rows.some(r=>r.lines.length)?money(t.income):"—"}</b></div><div>Bilinen maliyet<b>${rows.some(r=>r.records)?money(t.cost):"—"}</b></div></div>
    ${rows.length} araç · ${t.active} hareketli · ${rows.filter(r=>r.result<0).length} eksi fark
    ${t.review?'<p>Eksikler tamamlanana kadar toplam fark gösterilmez.</p>':''}
  </section>
  <details class="fp-help"><summary>Nasıl hesaplanır?</summary>
    İş günündeki ana para eksi araca bağlı maliyet. Kesinleşen hakedişte kayıtlı net tutar kullanılır. Tahsilatlar gelire eklenmez. KDV ayrımı olmayan maliyet brüt düşülür. Kayıtlı döküm tahminleri dahil olabilir.
    <p>Bu tutar net kâr değildir. Araca dağıtılmayan maaş, amortisman ve ortak giderler düşülmez. Litre, araca verilen yakıttır. İş saati motor saati değildir.</p>
    ${excluded} <a href="#/maliyet?from=${scope.from}&amp;to=${scope.to}">Maliyet defterini aç</a>
  </details>`;
}

function card(r,open){
  const state=status(r);
  const income=r.lines.length?money(r.income):r.count?'Belirsiz':'İş yok';
  const amount=r.result==null?titles[state]:money(r.result);
  const activity=Object.entries(r.units).map(([u,q])=>num(q)+' '+esc(u)).join(' · ');
  const share=r.income>0&&r.result!=null?num(Math.round(1000*r.result/r.income)/10)+'%':'';
  const tags=[r.estimated?'Döküm tahmini dahil':'',r.gross?'KDV ayrımı olmayan maliyet brüt düşüldü':'',r.legacy?'Eski fiyatın KDV temeli belirtilmemiş':''].filter(Boolean);
  return `<details class="card fp-row" data-row="${esc(r.id)}" data-state="${state}" ${open?'open':''}>
    <summary><div class="cp-line"><strong>${esc(r.name)}</strong><b class="fp-result">${amount}</b></div>
      <p>${esc([r.type,r.plate!==r.name?r.plate:''].filter(Boolean).join(' · '))} ${r.count?' · '+r.days+' gün · '+activity:r.active?' · İş kaydı yok':''}</p>
      ${r.active?`<div class="cp-split"><span>${r.issues.length?"Bilinen iş değeri":"İş değeri"} <b>${income}</b></span><span>Maliyet <b>${r.records?money(r.cost):'Kayıt yok'}</b></span></div>`:''}
      <div class="cp-line fp-more"><span>${esc(r.issues[0]?.label|| (share?'Katkı oranı '+share:r.last?'Son iş '+trDate(r.last):''))}</span><b></b></div>
    </summary>
    <div class="fp-detail">
    ${r.issues.map(x=>`<a class="fp-issue" href="${esc(x.href)}">${trDate(x.date)} ${esc(x.label)} ›</a>`).join('')}
    ${r.active?`<h3>Maliyet dağılımı</h3>
      ${Object.entries(r.parts).filter(([,v])=>v>0).map(([k,v])=>line(costNames[k],money(v))+`<progress aria-label="${costNames[k]}" max="${r.cost}" value="${v}"></progress>`).join('')}
      ${tags.length?`<p>${tags.join(' · ')}</p>`:''}
      ${line('Verilen yakıt',r.liters?num(r.liters)+' L':'Kayıt yok')}
      ${r.received?line('Bunun içinde müşteriden',num(r.received)+' L'):''}
      ${r.earned?line('İş karşılığı hak',num(r.earned)+' L'):''}
      ${r.pending?line('Mutabakat bekleyen',num(r.pendingLiters)+' L'):''}
      ${r.perUnit!=null?line(esc(r.unit)+' başına katkı',money(r.perUnit)):''}
      ${r.litersPerUnit!=null?line(esc(r.unit)+' başına yakıt',num(r.litersPerUnit)+' L'):''}
      ${r.lines.length?`<details class="fp-help"><summary>İş tutarları (${r.lines.length})</summary>${r.lines.map(x=>`<a href="${esc(x.href)}">${line(trDate(x.date)+' · '+x.label,money(x.amount))}</a>`).join('')}</details>`:''}`:''}
      <div class="cp-split"><a class="btn" href="#/filo/${encodeURIComponent(r.id)}">Araç kartı</a><a class="btn" href="${esc(r.costLink)}">Maliyetler</a></div>
    </div></details>`;
}

export async function profitScreen({root,query,db}){
  const options=obj=>Object.entries(obj).map(([k,v])=>`<option value="${k}">${v}</option>`).join('');
  root.innerHTML=appbar('Araç ve Makine Kârlılığı','Filo · İş değeri ve maliyetler')+`<div class="cp fp">
    <div class="cp-split"><label>Dönem<select data-period>${options(ranges)}</select></label>
    <label>Görünüm<select data-filter>${options(filters)}</select></label></div>
    <div class="cp-split" data-custom hidden><label>Başlangıç<input type="date" data-from></label><label>Bitiş<input type="date" data-to></label></div>
    <div data-info aria-live="polite"></div>
    <input type="search" data-search aria-label="Araç, tür veya plaka ara" placeholder="Araç, tür veya plaka ara">
    <div data-results></div></div>`;
  const el=k=>root.querySelector('[data-'+k+']');
  let selected=query.vehicle_id,model,scope,serial=0;
  const render=()=>{
    if(!model)return;
    const filter=el('filter').value,q=key(el('search').value);
    const rows=model.rows.filter(r=>(!selected||r.id===selected)&&
      (!q||[r.name,r.plate,r.type].some(x=>key(x).includes(q)))&&
      (filter==='all'||status(r)===filter||(filter==='ready'&&r.result!=null)));
    const rank={check:0,negative:1,ready:2,idle:3};
    rows.sort((a,b)=>rank[status(a)]-rank[status(b)]||a.result-b.result||String(a.name).localeCompare(String(b.name),'tr'));
    const opened=new Set([...root.querySelectorAll('[data-row][open]')].map(n=>n.dataset.row));
    el('info').innerHTML=(selected?'<button class="btn block" data-reset>Tüm filoya dön</button>':'')+
      (rows.length?summary(rows,model,scope):notice('info','Bu seçime uygun araç bulunamadı.'));
    el('reset')?.addEventListener('click',()=>{location.hash='#/filo-kar';});
    el('results').innerHTML=rows.map(r=>card(r,!!selected||opened.has(r.id))).join('');
  };
  const refresh=async()=>{
    const token=++serial,today=todayStr(),period=el('period').value;
    const custom=period==='custom';
    el('custom').hidden=!custom;
    for(const k of ['from','to']){
      el(k).max=today;
      if(!custom)el(k).value=profitPeriod(period,today)[k];
    }
    const range={from:el('from').value,to:el('to').value};
    try{
      if(!range.from||!range.to||range.from>range.to||range.to>today)throw Error('Tarihleri kontrol edin. Bitiş bugünü geçemez.');
      const data=await db.dumpAll();
      if(token!==serial||!root.isConnected)return;
      model=fleetProfit(data,range);scope=range;render();
    }catch(e){
      if(token!==serial)return;
      model=null;el('results').innerHTML='';el('info').innerHTML=notice('warn',esc(e.message));
    }
  };
  el('filter').onchange=el('search').oninput=render;
  el('period').onchange=el('from').onchange=el('to').onchange=refresh;
  const database=(await db.openDB()).name;
  if(!root.isConnected)return;
  const unwatch=watchRecords(e=>{if(e.database===database)refresh();});
  let timer;
  const midnight=()=>{
    const now=new Date();
    timer=setTimeout(()=>{refresh();midnight();},new Date(now.getFullYear(),now.getMonth(),now.getDate()+1)-now+1000);
  };
  midnight();
  const visible=()=>{if(!document.hidden)refresh();};
  document.addEventListener('visibilitychange',visible);
  const observer=new MutationObserver(()=>{
    if(!root.isConnected){clearTimeout(timer);unwatch();observer.disconnect();document.removeEventListener('visibilitychange',visible);}
  });
  observer.observe(root.parentNode,{childList:true});
  await refresh();
}
