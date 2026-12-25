import {appbar,esc,fmtTL,trDate,notice} from './ui.js';
import {todayStr,toKurus,fromKurus,matchSearch} from './core.js';
import {profitPeriod} from './fleet-profit-core.js';
import {siteProfit,buckets} from './site-profit-core.js';
import {watchRecords} from './record-refresh.js';

const money=n=>n==null?'—':fmtTL(n)+' ₺';
const num=n=>n.toLocaleString('tr-TR',{maximumFractionDigits:2});
const sum=(rows,k)=>fromKurus(rows.reduce((v,r)=>v+toKurus(r[k]),0));
const line=(a,b)=>`<div class="cp-line"><span>${a}</span><strong>${b}</strong></div>`;
const states={loss:'Zarar riski',review:'Eksik bilgi',low:'Hedefin altında',good:'Hedefte',idle:'Dönem işi yok'};
const rank=Object.keys(states);
const options=list=>Object.entries(list).map(([k,l])=>`<option value="${k}">${esc(l)}</option>`).join('');
const select=(label,id,list)=>`<label>${label}<select data-${id}>${options(list)}</select></label>`;

function overview(m,rows){
  const missing=rows.filter(r=>r.state==='review').length;
  const top=rows.every(r=>r.state==='idle')?'Dönem işi yok':missing?missing+' kayıtta eksik bilgi':money(sum(rows,'result'));
  const losses=rows.filter(r=>r.state==='loss').length;
  return `<div class="cp-hero">
    <div class="cp-line"><strong>${missing?'Dönem katkısı bekliyor':rows.some(r=>r.estimated)?'Tahmini katkı':'Kayıtlı katkı'}</strong>
    <span>${trDate(m.from)} – ${trDate(m.to)}</span></div>
    <div data-closing>${top}</div>
    <div class="cp-split"><span>Bilinen iş değeri<b>${rows.some(r=>r.sales.length)?money(sum(rows,'income')):'—'}</b></span>
      <span>Bilinen maliyet<b>${rows.some(r=>r.costs.length)?money(sum(rows,'cost')):'—'}</b></span></div>
    ${rows.some(r=>r.estimated)?line('Maliyet içindeki tahmini pay',money(sum(rows,'estimated'))):''}
    <div>${rows.length} sonuç · ${losses} zarar riski · ${rows.filter(r=>r.state==='good').length} hedefte</div>
  </div>`;
}

function details(r,m){
  const customer=encodeURIComponent(r.cid);
  const scope=new URLSearchParams({from:m.from,to:m.to,customer_id:r.cid});
  if(r.sid)scope.set('site_id',r.sid);
  const title=r.sites?r.customer:r.site;
  const label=r.sites?r.sites.length+' iş grubu':r.customer;
  const quantity=r.units.map(([k,v])=>num(v)+' '+esc(k)).join(' · ');
  const price=r.price;
  return `<details class="card fp-row" data-item="${esc(r.key)}" data-state="${r.state}">
    <summary>
      <div class="cp-line"><strong>${esc(title)}</strong><span class="sp-badge">${states[r.state]}</span></div>
      <p>${esc(label)} · ${r.count} iş ${quantity?' · '+quantity:''}</p>
      <div class="cp-line"><span>${r.estimated?'Tahmini katkı':'Dönem katkısı'}</span>
        <strong>${r.result==null?'Hesaplanamadı':money(r.result)+(r.rate==null?'':' · %'+num(r.rate))}</strong></div>
      <div class="cp-split"><span>İş değeri<b>${r.sales.length?money(r.income):'—'}</b></span><span>Maliyet<b>${r.costs.length?money(r.cost):'—'}</b></span></div>
      ${r.due>0?`<p class="sp-due">Tarihi geçen alacak · ${money(r.due)}</p>`:''}
      <div class="cp-line fp-more"><span>${esc(r.flags[0]?.text||(r.estimated?'Tahmini pay içerir':'Kayıtlı tutarlar'))}</span><b></b></div>
    </summary>
    <div class="fp-detail">
      ${r.flags.map(x=>`<a class="fp-issue" href="${esc(x.href)}">${esc(x.text)} ›</a>`).join('')}
      ${r.sites?`<h3>Bugünkü tahsilat durumu</h3>
        ${line('Açık alacak',money(r.balance))}
        ${r.review?'<p>Vade ve sözleri kontrol edin.</p>':line('Tarihi geçen',money(r.due))}
        <a href="#/tahsilat/${customer}">Tahsilatları incele ›</a>
        <h3>Şantiye katkıları</h3>
        ${r.sites.map(s=>`<button class="sp-site" data-site="${esc(s.key)}">${line(esc(s.site),money(s.result)+' ›')}</button>`).join('')}`:''}
      <h3>Maliyet dağılımı</h3>
      ${Object.entries(buckets).map(([key,name])=>{
        const costs=r.costs.filter(x=>x.kind===key);
        if(!costs.length)return '';
        const amount=fromKurus(costs.reduce((n,x)=>n+x.cents,0));
        return line(name,money(amount))+`<progress aria-label="${name}" max="${r.cost||1}" value="${amount}"></progress>`;
      }).join('')}
      ${line('Kayıtlı maliyet',r.costs.length?money(r.actual):'—')}
      ${line('Tahmini pay',r.costs.length?money(r.estimated):'—')}
      ${r.costs.some(x=>x.gross)?'<p>KDV ayrımı olmayan tutarlar brüt düşüldü.</p>':''}
      ${price?`<div class="sp-scenario" data-scenario><strong>${esc(price.unit)} başına · KDV hariç</strong>
        ${line('Dönem ortalaması',money(price.current))}
        ${line('%'+m.margin+' hedef için',money(price.target))}
        <small>Bu bir denemedir. ${r.estimated?'Tahmini maliyet içerir. ':''}Kayıtlı fiyat değişmez.</small></div>`:''}
      ${r.sales.length?`<details class="fp-help"><summary>İş ve sözleşme tutarları (${r.sales.length})</summary>
      ${r.sales.map(x=>`<a href="${esc(x.href)}">${line(trDate(x.date)+' · '+esc(x.label),money(fromKurus(x.cents)))}</a>`).join('')}</details>`:''}
      ${r.costs.length?`<details class="fp-help"><summary>Maliyet kaynakları (${r.costs.length})</summary>
      ${r.costs.map(x=>`<a href="${esc(x.href)}">${line([trDate(x.date),buckets[x.kind],x.estimate?'Tahmin':'Kayıt'].filter(Boolean).join(' · '),money(fromKurus(x.cents)))}</a>`).join('')}</details>`:''}
      <div class="cp-split"><a class="btn" href="${r.sid?'#/santiyeler/'+encodeURIComponent(r.sid):'#/musteriler/'+customer}">${r.sid?'Şantiye':'Müşteri'} kartı</a>
        <a class="btn" href="#/maliyet?${esc(scope.toString())}">Maliyetler</a></div>
    </div></details>`;
}

export async function siteProfitScreen({root,query,db}){
  root.innerHTML=appbar('Şantiye ve Müşteri Kârlılığı','Yönetici görünümü · Salt okunur')+`
    <section class="cp fp sp">
    <div class="cp-rates" role="group" aria-label="Karşılaştırma">
      <button data-view="sites">Şantiyeler</button><button data-view="clients">Müşteriler</button></div>
    <div class="cp-split">
      ${select('Dönem','period',{month:'Bu ay',last:'Geçen ay',rolling:'Son 30 gün',year:'Bu yıl',custom:'Tarih seç'})}
      ${select('Görünüm','state',{all:'Tümü',...states,late:'Tarihi geçen'})}
    </div>
    <div class="cp-split" data-custom hidden><label>Başlangıç<input type="date" data-from></label><label>Bitiş<input type="date" data-to></label></div>
    <div data-focus></div>
    <div data-info aria-live="polite"></div>
    <details class="sp-settings"><summary>Sıralama ve hedef <b data-target></b></summary>
    <div class="cp-split sp-options">
      ${select('Sıralama','order',{risk:'Önce riskler',best:'Katkı yüksek',turnover:'İş değeri yüksek',rate:'Oran düşük'})}
      <label>Hedef (%)<input type="number" data-margin inputmode="numeric" min="0" max="99" value="25"></label>
    </div>
    </details>
    <input type="search" data-find aria-label="Müşteri veya şantiye ara" placeholder="Müşteri veya şantiye ara">
    <div data-results></div>
    <details class="fp-help"><summary>Hesap ve kapsam</summary>
      <p>Seçimdeki KDV hariç iş değeri ve bağlantılı sözleşme bedellerinden maliyetler düşülür. Tahsilat ikinci gelir sayılmaz. Açık alacaklar bugüne aittir ve yalnız müşteri görünümündedir.</p>
      <p>Araç yakıtı aynı birimdeki işlere miktar oranında, günlük ücret kişinin o günkü işlerine eşit payla dağıtılabilir. Bu paylar ve döküm tahminleri tahmini maliyettir.</p>
      <p>Dağıtılmayan genel giderler ve amortisman hariçtir. Net muhasebe kârı değildir. Aynı müşteri ve şantiyede tek tip ve tek birimli işler için hedef fiyat, birim maliyetin (1 − hedef oran) değerine bölünmesiyle hesaplanır.</p>
      <p data-outside></p>
      <a href="#/filo-kar">Araç ve Makine Kârlılığı ›</a>
    </details>
    </section>`;
  const el=k=>root.querySelector('[data-'+k+']');
  let view=query.customer_id?'clients':'sites',focus=null,scope=query.customer_id||query.site_id;
  let model,data,notes,serial=0;
  const setView=next=>{
    view=next;
    for(const b of root.querySelectorAll('[data-view]'))b.setAttribute('aria-pressed',String(b.dataset.view===view));
    el('state').querySelector('[value=late]').hidden=view!=='clients';
  };
  function render(){
    if(!model)return;
    const state=el('state').value,order=el('order').value,find=el('find').value.trim();
    const rows=model[view].filter(r=>(!scope||(view==='clients'?r.cid:r.sid)===scope)&&(!focus||focus===r.key)&&
      (state==='all'||r.state===state||state==='late'&&r.due>0)&&
      matchSearch([r.customer,r.site,...(r.sites||[]).map(x=>x.site)].join(' '),find));
    rows.sort((a,b)=>{
      if(order==='turnover')return b.income-a.income;
      if(order==='best')return Number(a.result==null)-Number(b.result==null)||b.result-a.result;
      if(order==='rate')return Number(a.rate==null)-Number(b.rate==null)||a.rate-b.rate;
      return rank.indexOf(a.state)-rank.indexOf(b.state)||a.result-b.result;
    });
    el('find').hidden=!!(focus||scope);
    el('focus').innerHTML=focus||scope?'<button class="btn block" data-clear>Tümünü göster</button>':'';
    el('info').innerHTML=rows.length?overview(model,rows):notice('info','Bu seçimde kayıt bulunamadı. Dönemi veya filtreleri değiştirin.');
    const x=model.excluded;
    el('outside').textContent='Dönem genelinde kapsam dışında kalanlar · '+x.jobs+' iş, '+x.costs+' maliyet satırı. Tarihi doğrulanamayan kayıt sayısı '+x.dates+'.';
    const opened=new Set([...root.querySelectorAll('[data-item][open]')].map(n=>n.dataset.item));
    el('results').innerHTML=rows.map(r=>details(r,model)).join('');
    for(const row of root.querySelectorAll('[data-item]'))row.open=!!(focus||scope||opened.has(row.dataset.item));
  }
  function update(){
    const today=todayStr(),period=el('period').value;
    el('target').textContent='%'+el('margin').value;
    el('custom').hidden=period!=='custom';
    for(const field of ['from','to']){
      el(field).max=today;
      if(period!=='custom')el(field).value=profitPeriod(period,today)[field];
    }
    try{
      model=siteProfit(data,{today,from:el('from').value,to:el('to').value,margin:el('margin').valueAsNumber,notes});
      render();
    }catch(e){
      model=null;el('info').innerHTML=notice('warn',esc(e.message));el('results').innerHTML='';
    }
  }
  const refresh=async()=>{
    const own=++serial;
    try{
      const snapshot=await db.dumpAll(),memo=await db.metaGet('collect_notes');
      if(own!==serial||!root.isConnected)return;
      data=snapshot;notes=memo||{};update();
    }catch{
      if(own!==serial)return;
      model=data=null;el('results').innerHTML='';el('info').innerHTML=notice('warn','Kayıtlar okunamadı. Ekranı tekrar açın.');
    }
  };
  el('find').oninput=el('state').onchange=el('order').onchange=render;
  el('period').onchange=el('from').onchange=el('to').onchange=el('margin').oninput=()=>{if(data)update();};
  root.querySelector('.sp').onclick=e=>{
    const b=e.target.closest('button');
    if(!b||!b.matches('[data-clear],[data-view],[data-site]'))return;
    setView(b.dataset.view||(b.dataset.site?'sites':view));
    scope=null;focus=b.dataset.site||null;el('state').value='all';el('find').value='';
    render();
    if(focus)el('info').scrollIntoView({block:'center'});
  };
  setView(view);
  const database=(await db.openDB()).name;
  if(!root.isConnected)return;
  const unwatch=watchRecords(e=>{if(e.database===database)refresh();});
  const visible=()=>{if(!document.hidden)refresh();};
  document.addEventListener('visibilitychange',visible);
  let timer;
  const midnight=()=>{
    const now=new Date();
    timer=setTimeout(()=>{refresh();midnight();},new Date(now.getFullYear(),now.getMonth(),now.getDate()+1)-now+1000);
  };
  midnight();
  const observer=new MutationObserver(()=>{
    if(!root.isConnected){clearTimeout(timer);unwatch();observer.disconnect();document.removeEventListener('visibilitychange',visible);}
  });
  observer.observe(root.parentNode,{childList:true});
  await refresh();
}
