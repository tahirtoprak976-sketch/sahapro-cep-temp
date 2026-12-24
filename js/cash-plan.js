// Ekrandaki senaryoların ömrü bu görünümdür. Kayıt yazma yetkisi yoktur.
import {cashAmountInput,cashScenario,datedReceipts} from './cashflow-core.js';
import {pendingCustomerCash} from './executive-home.js';
import {addDays,fmtTL} from './core.js';
import {esc,trDate,todayStr,notice} from './ui.js';
const tl=n=>n==null?'Bilinmiyor':fmtTL(n)+' ₺';
const short=d=>trDate(d).slice(0,5);

export function planHTML(F,data) {
  const held=pendingCustomerCash(data,F.today);
  return `<section class="cp" data-plan>
    <div class="cp-controls">
      <label>Dönem<select data-days>${[7,14,30,35].map(n=>`<option value="${n}" ${n===35?'selected':''}>${n} gün</option>`).join('')}</select></label>
      <div><span>Tahsilat oranı</span><div class="cp-rates">${[100,50,0].map(n=>`<button data-rate="${n}" aria-pressed="${n===100}">% ${n}</button>`).join('')}</div></div>
    </div>
    <div data-cp-summary aria-live="polite"></div>
    <details class="cp-sim card" data-sim>
      <summary>Gecikme ve ek ödeme dene</summary>
      <p>Yalnız bu ekranda hesaplanır. Çıkınca veya yenileyince sıfırlanır.</p>
      <label>Gecikecek tahsilat<select data-delay></select></label>
      <div class="cp-split" data-delay-fields hidden>
        <label>Geciken kısım (₺)<input data-portion type="text" inputmode="decimal"></label>
        <label>Yeni tarih<input data-newdate type="date"></label>
      </div>
      <div class="cp-split">
        <label>Ek ödeme (₺)<input data-extra type="text" placeholder="Mazot, taksit…" inputmode="decimal"></label>
        <label>Ödeme tarihi<input data-paydate type="date" min="${F.today}" value="${F.today}"></label>
      </div>
      <p>Oran, gecikme sonrası dönemde kalan tahsilatlara uygulanır. Ek ödeme mevcut giderlere ilave edilir.</p>
    </details>
    <div class="cp-line"><label class="cp-option"><input type="checkbox" data-late> Gecikenleri bugün bekle</label><button class="btn sm" data-reset>Sıfırla</button></div>
    <div data-cp-detail></div>
    <div class="card cp-held">
      <div class="cp-line"><strong>Personelde</strong><b>${tl(held.personnel)}</b></div>
      <div class="cp-line"><span>Teslim bildirildi</span><b>${tl(held.reported)}</b></div>
      <p>Kasa kabulü bekleyen tutarlar ayrıca eklenmedi. Başlangıç tutarına yalnız elinizdeki kasa ve banka parasını yazın.</p>
      <a href="#/gunsonu">Gün sonu kontrolüne git ›</a>
    </div>
    <div class="cp-split"><a class="btn" href="#/tahsilat">Alacaklar</a><a class="btn" href="#/odeme-takibi">Ödeme takibi</a></div>
    <a class="btn block" href="#/haftalik-para">Haftalık vade listesi</a>
    <p>Bu plan kayıtlı vadeleri, çekleri ve sözleri dikkate alır. Tarihsiz alacaklar yalnız aşağıdaki geniş tahminde yer alır. Maaş ve giderlerin günleri yaklaşık olabilir. Vergi, kredi ve kayıtsız borçları ayrıca kontrol edin.</p>
  </section>`;
}

function dayRow(day) {
  const body=day.items.map(x=>{
    const label=esc(x.label)+(x.postponed?' · ertelendi':x.late?' · vadesi geçti':!x.sure&&!x.scenario?' · tahmini':'');
    const line=`<span>${label}${x.originalDate&&x.originalDate!==day.date?' · '+trDate(x.originalDate):''}</span><b>${x.dir==='out'?'−':'+'}${tl(x.amount)}</b>`;
    return x.href?`<a class="cp-line" href="${esc(x.href)}">${line}</a>`:`<div class="cp-line">${line}</div>`;
  }).join('');
  return `<details class="cp-day" data-day="${day.date}">
    <summary><strong>${trDate(day.date)}</strong><b class="${day.balance<0?'cp-red':''}">${day.balance===null?'—':tl(day.balance)}</b>
    <small>Giriş ${tl(day.income)} · Çıkış ${tl(day.out)}</small></summary>${body}</details>`;
}

function display(F,s,baseline,changed) {
  const active=s.calendar.filter(x=>x.items.length);
  const status=s.firstGap?`<div class="cp-gap" data-gap><strong>İlk açık · ${trDate(s.firstGap.date)}</strong> ${tl(-s.firstGap.balance)} eksik</div>`:
    F.start===null?'<p>Günlük bakiyeyi görmek için bugünkü başlangıç tutarını girin.</p>':
    !F.complete?'<p>Eksik kayıtlar nedeniyle sonuç kısmi.</p>':'<p>Hesaba giren kalemlerle gün sonunda açık görünmüyor.</p>';
  const comparison=changed&&s.closing!==null?`<p>İlk plana göre fark <b data-impact>${tl(s.closing-baseline.closing)}</b></p>`:'';
  const summary=`<div class="cp-hero">
    <div class="cp-line"><span>${changed?'Senaryo':'Plan'} · dönem sonu</span><span>${trDate(s.end)}</span></div>
    <div data-closing>${s.closing===null?'Beyan gerekli':tl(s.closing)}</div>
    <div class="cp-split"><div>Beklenen giriş<b data-in>${tl(s.income)}</b></div><div>Toplam çıkış<b data-outflow>${tl(s.out)}</b></div></div>
    ${s.low?`<div class="cp-line"><span>En düşük · ${short(s.low.date)}</span><b data-low>${tl(s.low.balance)}</b></div>`:''}
    ${status}${comparison}</div>
    ${F.reviews.length?notice('warn',F.reviews.length+' kontrol bekliyor. Tutarlar eksik olabilir. Aşağıdaki kaynakları inceleyin.'):''}
    ${s.overdue?`<p data-overdue>Gecikmiş tahsilat · ${tl(s.overdue)}</p>`:''}`;
  const detail=`<p>Çıkışların ${tl(s.estimates)} kısmı tahmini. Günlük bakiye aynı günün tüm hareketlerinden sonraki tutardır.</p>
    <details class="card" data-calendar><summary>Günlük hareketler · ${active.length} gün</summary>
    ${active.map(dayRow).join('')||'<p>Bu dönemde hesaplanan hareket yok.</p>'}</details>`;
  return {summary,detail};
}

export function bindPlan(root,F) {
  const el=name=>root.querySelector('[data-'+name+']');
  const receipts=datedReceipts(F);
  let rate=100;
  const days=()=>Number(el('days').value);
  const end=()=>addDays(F.today,days()-1);
  const buttons=root.querySelectorAll('[data-rate]');
  const options=()=>{
    el('delay').innerHTML='<option value="">Gecikme yok</option>'+receipts.map((r,i)=>
      r.date>end()||r.late&&!el('late').checked?'':`<option value="${i}">${esc(r.label)} · ${trDate(r.originalDate)} · ${tl(r.amount)}</option>`).join('');
    el('delay-fields').hidden=true;
    el('paydate').max=end();
    el('late').disabled=!receipts.some(x=>x.late);
  };
  function draw() {
    const box=el('cp-detail'),calendarOpen=el('calendar')?.open;
    for(const b of buttons) b.setAttribute('aria-pressed',String(rate===Number(b.dataset.rate)));
    try {
      if (F.today!==todayStr()) throw Error('Gün değişti. Güncel hareketler için ekranı yenileyin.');
      const delay=el('delay').value===''?null:{index:Number(el('delay').value),amount:cashAmountInput(el('portion').value),date:el('newdate').value};
      const extra=el('extra').value.trim()?{date:el('paydate').value,amount:cashAmountInput(el('extra').value)}:null;
      const includeLate=el('late').checked;
      const s=cashScenario(F,{days:days(),rate,delay,extra,includeLate});
      const result=display(F,s,cashScenario(F,{days:days()}),rate!==100||delay||extra||includeLate);
      el('cp-summary').innerHTML=result.summary;
      if (el('overdue')) el('overdue').append(includeLate?' · orana dahil':' · plana dahil değil');
      box.innerHTML=result.detail;
      el('calendar').open=!!calendarOpen;
    } catch(e) {
      el('cp-summary').innerHTML=notice('danger',e.message);
      box.textContent='';
    }
  }
  for(const b of buttons) b.onclick=()=>{rate=Number(b.dataset.rate);draw();};
  el('delay').onchange=()=>{
    const row=receipts[Number(el('delay').value)];
    el('delay-fields').hidden=el('delay').value==='';
    if(row) {
      el('portion').value=String(row.amount).replace('.',',');
      el('newdate').min=addDays(row.date,1);
      el('newdate').value=addDays(end(),1);
    }
    draw();
  };
  el('days').onchange=el('late').onchange=()=>{
    const old=el('delay').value;
    options();
    if (old && [...el('delay').options].some(o=>o.value===old)) {
      el('delay').value=old;
      el('delay-fields').hidden=false;
    }
    draw();
  };
  for(const name of ['extra','paydate','portion','newdate']) el(name).oninput=draw;
  el('reset').onclick=()=>{
    rate=100;
    el('extra').value='';
    el('paydate').value=F.today;
    el('late').checked=false;
    options();draw();
  };
  options();draw();
}
