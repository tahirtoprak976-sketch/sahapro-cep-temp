// Tahsilat Takibi (#/tahsilat, #/tahsilat/{müşteri}): kim ne kadar borçlu, kaç gündür; ödeme sözü; WhatsApp hatırlatma.
import { confirmDialog, qs, esc, appbar, notice, toast, stat, li, emptyState, shareText, fmtTL, trDate, todayStr } from "./ui.js";
import {collectionAgenda, groups, hasPromise, promisePatch, updateCollectionNote} from './collection-agenda.js';
import { isActive, matchSearch, toKurus, fromKurus, stableStringify } from "./core.js";

const money=n=>fmtTL(n)+' ₺';
const NOTES = "collect_notes";

function emptyScopeText(core, d, customerId = null) {
  const ids = customerId ? [customerId] : (d.customers || []).filter(c => isActive(c) && !c.internal).map(c => c.id);
  const missing = ids.reduce((n, id) => n + core.unpricedGroups(d, id).reduce((sum, group) => sum + group.works.length, 0), 0);
  return `${missing ? `${missing} işin fiyatı girilmemiş; TL alacağına katılmadı. ` : "Fiyatı girilmemiş işler TL alacağına katılmaz. "}Mazot (L) hesabı ayrı izlenir. Bu görünüm tüm hesapların kapandığı anlamına gelmez.`;
}

export async function screen(ctx) {
  if (ctx.parts[0] !== "tahsilat") return false;
  const { root, db } = ctx;
  const core = await import("./collect-core.js");
  const [d, notes, iban] = await Promise.all([db.dumpAll(), db.metaGet(NOTES), db.metaGet("collect_iban")]);
  const today = todayStr();
  const res = collectionAgenda(d, {today,notes:notes||{}});
  if (ctx.parts[1]) return detail(ctx, core, d, res, notes || {}, iban || "", ctx.parts[1]);
  const b=res.buckets, soon=res.cheques.filter(q=>q.days_left<=30||q.status==="Karşılıksız");
  const open=res.rows.filter(r=>r.total>0);
  const invalid=res.rows.some(r=>r.invalid);
  root.innerHTML=appbar("Tahsilat ve Alacaklar",trDate(today)+" itibarıyla",{
    right:'<button class="btn sm" data-refresh>Yenile</button>'
  }) + `<section class="ar-desk" data-collection-agenda>
    <div class="ar-hero">
      <button type="button" data-ar-group="all" aria-pressed="true">
        <span>Açık alacak · ${open.length} müşteri</span>
        <strong>${money(res.total)}</strong><small>Tümünü göster</small>
      </button>
      <div class="ar-grid">${Object.entries(groups).map(([key,label])=>{
        const count=res.rows.filter(r=>key==='review'?r.review:r.parts[key]>0).length;
        return `<button type="button" data-ar-group="${key}" aria-pressed="false"><span>${label} · ${count}</span><b>${money(res.sums[key])}</b></button>`;
      }).join('')}</div>
    </div>
    ${invalid?notice('danger','Geçersiz hareketler var. Tutarlar eksik olabilir. Kontrol gerekli bölümüne bakın.'):''}
    <p class="muted small">Vade ve sözler açık alacağın içindedir. İleri tarihli hareketler bugünkü bakiyeye katılmaz.</p>
    ${res.rows.length?`<div class="ar-search">
      <input data-ar-search type="search" aria-label="Müşteri veya ana firma ara" placeholder="Müşteri / ana firma ara">
      <select data-ar-order aria-label="Sıralama"><option value="due">Öncelik</option><option value="amount">Tutar ↓</option><option value="name">Ad A–Z</option></select>
    </div>
    <div class="ar-sub" aria-live="polite" data-ar-summary></div>
    <div data-ar-list></div>`:emptyState('✓','Kayıtlı açık TL alacağı yok',`<p class="small muted">${esc(emptyScopeText(core,d))}</p>`)}
    <details class="card"><summary class="strong">Alacak yaşı ve hesaplama</summary>
      <p>Kalemin yaşı ödeme vadesini göstermez. Tahsilatlar yaş hesabında en eski kalemden düşer.</p>
      <div class="ar-grid">${core.BUCKETS.map(x=>stat(fmtTL(b[x.key]),x.label+' · ₺')).join('')}</div>
      <p>Hakedişe girmemiş açık iş tutarı ${money(res.unbilled)}. Fiyatı bilinmeyen işler ve litre alacakları dahil değildir.</p>
      <p>Aktif vade planı varsa aynı müşterinin ödeme sözü ikinci kez sayılmaz. Eşleşmeyen plan ve sözler kontrol için ayrılır.</p>
      <a class="btn" href="#/vadeler">Vade planları</a>
    </details>
    </section>
    <div class="section-title">Çek / Senet vadeleri <span class="muted small">30 gün içinde</span></div>
    ${soon.length ? soon.map((q) => li({
      ic: q.status === "Karşılıksız" ? "⛔" : q.direction === "Alınan" ? "📥" : "📤",
      href: "#/ceksenet/" + q.id,
      t1: esc(`${q.kind} #${q.document_no} · ${q.direction === "Alınan" ? "tahsil edilecek" : "ödenecek"}`),
      t2: esc(`${partyName(d, q)} · vade ${trDate(q.due_date)} · ${q.status === "Karşılıksız" ? "KARŞILIKSIZ" : q.days_left < 0 ? -q.days_left + " gün geçti" : q.days_left === 0 ? "bugün" : q.days_left + " gün kaldı"}`),
      end: `<span class="amt">${fmtTL(q.amount)} ₺</span>`,
    })).join("") : '<div class="muted small" style="padding:4px 8px">Yaklaşan çek/senet yok.</div>'}
    <div class="row" style="gap:8px;margin-top:6px"><button class="btn sm grow" data-go="#/ceksenet/new">+ Çek / Senet</button><button class="btn sm grow" data-go="#/ceksenet">Çek/Senet defteri ›</button></div>
    <div class="section-title">Hatırlatma ayarı</div>
    <div class="card"><div class="field"><label>IBAN (hatırlatma mesajının altına eklenir, boş bırakılabilir)</label><input data-iban value="${esc(iban || "")}" placeholder="TR.."></div>
      <button class="btn sm" data-iban-save>Kaydet</button></div>
    ${notice("info", "Alacak = kesinleşen hakedişler + hakedişe girmemiş fiyatlı işler − tahsilatlar. Tahsilat en eski borçtan düşülür. Fiyatı girilmemiş ya da mazotla ödenen işler alacağa sayılmaz.")}`;
  qs('[data-refresh]',root).onclick=()=>ctx.reload();
  if (res.rows.length) bindFilters(root,res,today,core);
  qs("[data-iban-save]", root).addEventListener("click", async () => {
    await db.metaSet("collect_iban", qs("[data-iban]", root).value.trim().toUpperCase());
    toast("Kaydedildi", "ok");
  });
  return true;
}

function bindFilters(root,res,today,core) {
  const search=qs('[data-ar-search]',root), order=qs('[data-ar-order]',root);
  let group='all';
  const draw=()=>{
    const amount=r=>group==='all'?r.total:r.parts[group];
    const list=res.rows.filter(r=>(group==='all'||(group==='review'?r.review:amount(r)>0))&&matchSearch([r.name,r.parent].join(' '),search.value));
    if (order.value==='amount') list.sort((a,b)=>amount(b)-amount(a));
    if (order.value==='name') list.sort((a,b)=>a.name.localeCompare(b.name,'tr'));
    const sum=fromKurus(list.reduce((n,r)=>n+toKurus(amount(r)),0));
    qs('[data-ar-summary]',root).innerHTML=`<span>${groups[group]||'Takip listesi'} · ${list.length} müşteri</span><strong>${money(sum)}</strong>`;
    qs('[data-ar-list]',root).innerHTML=list.length?list.map(r=>{
      const dates=r.schedule.filter(x=>group==='all'||group==='review'||x.group===group);
      const first=dates[0];
      const caption=r.review?'Kontrol gerekli':!first?'Tarihsiz':first.source+' · '+trDate(first.date)+(dates.length>1?' · +'+(dates.length-1):'');
      const tags=[r.parent && 'Ana firma '+r.parent,r.oldest_days!=null&&'En eski kalem '+r.oldest_days+' gün',
        r.last_payment&&'Son ödeme '+trDate(r.last_payment.date),r.reminded_days!=null&&'Hatırlatma '+trDate(core.reminderDay(r.reminded_at)),
        r.cheque_count&&r.cheque_count+' çek/senet · '+money(r.cheque_total),r.held.length&&'Kasa teslimini kontrol et',r.future&&'İleri tarihli kayıt var'];
      return `<a class="ar-item" href="#/tahsilat/${encodeURIComponent(r.id)}" data-ar-row="${esc(r.id)}">
        <div class="ar-sub"><strong>${esc(r.name)}</strong><b>${money(amount(r))}</b></div>
        <div class="ar-sub"><span class="ar-flag ${r.review||first?.date<today?'ar-alert':''}">${esc(caption)}</span>
        ${amount(r)!==r.total?`<small>Açık ${money(r.total)}</small>`:first&&!r.review&&group==='all'?`<small>${money(first.amount)}</small>`:''}</div>
        <small class="muted">${esc(tags.filter(Boolean).join(' · '))}</small></a>`;
    }).join(''):'<p class="card">Bu seçimde müşteri bulunamadı.</p>';
  };
  for (const btn of root.querySelectorAll('[data-ar-group]')) btn.onclick=()=>{
    group=btn.dataset.arGroup;
    for (const x of root.querySelectorAll('[data-ar-group]')) x.setAttribute('aria-pressed',String(x===btn));
    draw();
  };
  search.oninput=draw;
  order.onchange=draw;
  draw();
}

function partyName(d, q) {
  const s = { customer: "customers", supplier: "suppliers", contractor: "contractors" }[q.party_type];
  return (d[s] || []).find((x) => x.id === q.party_id)?.name || "—";
}

async function detail(ctx, core, d, res, notes, iban, cid) {
  const { root, db } = ctx;
  const c = (d.customers || []).find((x) => x.id === cid && !x.internal && isActive(x));
  if (!c) { root.innerHTML = appbar("Tahsilat", "", { back: "#/tahsilat" }) + emptyState("🏢", "Müşteri bulunamadı"); return true; }
  const r=res.rows.find(x=>x.id===cid);
  const n=notes[cid]||{}, today=res.today;
  const positive=r?.total>0;
  const wa=core.waPhone(c.phone);
  const tone0=r?.parts.late?'net':'nazik';
  const plan=r?.schedule||[];
  const link=`<a class="btn" href="#/cari/${encodeURIComponent(cid)}">Cari ekstre</a>`;
  const clear=hasPromise(n)?'<button class="btn" data-pclear>Sözü kaldır</button>':'';
  root.innerHTML=appbar(c.name,'Tahsilat · '+trDate(today),{right:'<button class="btn sm" data-refresh>Yenile</button>'})+
    `<section class="ar-desk" data-ar-detail="${esc(cid)}">
    ${positive?`<div class="ar-hero ar-balance"><span>Açık alacak</span><strong>${money(r.total)}</strong>
      En eski kalem ${r.oldest_days} gün · ${r.last_payment?'Son ödeme '+trDate(r.last_payment.date)+' · '+money(r.last_payment.amount):'Ödeme kaydı yok'}</div>`:
      `<div class="card"><strong>Bu müşteride kayıtlı açık TL alacağı yok</strong><p>${esc(emptyScopeText(core,d,cid))}</p>
      ${r?.advance?'Müşteri lehine '+money(r.advance):''}</div>`}
    ${r?.issues.map(x=>notice('warn',x)).join('')||''}
    ${r?.future?notice('info','İleri tarihli hareketler bugünkü tutara dahil edilmedi.'):''}
    ${r?.held.map(x=>`<a class="card ar-item" data-ar-held href="#/kasa/${encodeURIComponent(x.id)}">
      <strong>${x.cash_status==='PERSONELDE'?'Personelde':'Teslim bildirildi'} · ${money(x.amount)}</strong>
      <p>${trDate(x.date)} · Mevcut tahsilatın kasa durumunu kontrol edin. Tekrar tahsilat girmeyin.</p></a>`).join('')||''}
    <div class="ar-grid">${positive&&!r.invalid?`<a class="btn primary" data-ar-cash href="#/finans/kasa/new?customer_id=${encodeURIComponent(cid)}">Tahsilat gir</a>`:''}${link}</div>
    ${plan.length||positive?`<div class="section-title">Tahsilat takvimi</div><div class="card">
      ${plan.map(x=>{
        const text=`<span>${x.source}${x.date?' · '+esc(trDate(x.date)):''}</span><b>${x.amount===null?'İncele':money(x.amount)}</b>`;
        return r.planned?`<a class="ar-sub" href="${esc(x.href)}">${text} ›</a>`:`<div class="ar-sub">${text}</div>`;
      }).join('')}
      ${r.parts.undated?`<div class="ar-sub"><span>Tarihsiz</span><b>${money(r.parts.undated)}</b></div>`:''}
      ${r.planned?'<p class="muted small">Vade planı önceliklidir. Ödeme sözü ayrıca toplanmaz.</p>':''}</div>`:''}
    ${(positive&&!r.invalid)||clear||n.note?`<details class="card" ${!positive||r.review?'open':''} data-ar-promise>
      <summary class="strong">Ödeme sözü ve takip notu</summary>
      <p class="small muted">Söz kaydı para hareketi oluşturmaz. Not yalnız iç kullanım içindir.</p>
      ${positive&&!r.invalid?`<div class="ar-grid">
        <label>Tarih<input type="date" data-pdate value="${esc(n.promise_date||'')}"></label>
        <label>Tutar (₺)<input type="text" inputmode="decimal" data-pamt value="${esc(String(n.promise_amount??'').replace('.',','))}"></label></div>
        <label>Not<input data-pnote value="${esc(n.note||'')}" placeholder="Görüşme notu"></label>`:
        `<p>${esc([n.promise_date,n.promise_amount!=null&&n.promise_amount!==''?n.promise_amount+' ₺':'',n.note].filter(Boolean).join(' · '))}</p>`}
      <div class="ar-grid">${positive&&!r.invalid?'<button class="btn primary" data-psave>Sözü kaydet</button>':''}${clear}</div>
    </details>`:''}
    ${positive&&!r.invalid?`
    <div class="section-title">Hatırlatma hazırla</div>
    <div class="card">
      <div class="field"><label>Üslup</label><select data-tone>${Object.entries(core.TONES).map(([k, v]) => `<option value="${k}" ${k === tone0 ? "selected" : ""}>${v}</option>`).join("")}</select></div>
      <div class="field"><label>Mesaj (göndermeden önce düzeltebilirsiniz)</label><textarea data-msg rows="10"></textarea></div>
      ${wa ? "" : `<div class="field"><label>Müşterinin telefonu yok — eklerseniz WhatsApp doğrudan açılır</label><div class="row" style="gap:6px"><input data-phone type="tel" placeholder="05xx xxx xx xx" class="grow"><button class="btn sm" data-phone-save>Kaydet</button></div></div>`}
      <div class="row" style="gap:8px">
        ${wa ? `<button class="btn primary grow" data-wa>📲 WhatsApp'ta aç (${esc(c.phone)})</button>` : ""}
        <button class="btn ${wa ? "" : "primary"} grow" data-share>📤 Paylaş / Kopyala</button>
      </div>

      <p class="muted small">Paylaşmak veya kopyalamak gönderim olarak kaydedilmez.</p>
      <button class="btn" data-sent>Gönderdiğimi işaretle</button>
      <p data-reminder-day>${r.reminded_days!=null?'Son işaretleme · '+trDate(core.reminderDay(r.reminded_at)):'Hatırlatma kaydı yok'}</p>
    </div>`:''}
    ${positive?`
    <div class="section-title">Açık kalemler (${r.open.length}) <span class="muted small">eskiden yeniye</span></div>
    ${r.open.map((x) => li({
      ic: x.kind === "hakedis" ? "📑" : x.kind === "is" ? "⚒" : "±",
      href: x.kind === "is" ? "#/isler/" + x.ref : x.kind === "hakedis" ? "#/hakedis/" + x.ref : "",
      t1: esc(`${trDate(x.date)} · ${x.label}`),
      t2: esc(`${x.days} gün${x.left < x.amount ? ` · ${fmtTL(x.amount)} ₺'nin kalanı` : ""}${x.kind === "is" ? " · hakedişe girmedi" : ""}`),
      end: `<span class="amt">${fmtTL(x.left)} ₺</span>`,
    })).join("")}`:''}</section>`;
  qs('[data-refresh]',root).onclick=()=>ctx.reload();
  if (!r && !n.note) return true;
  const pane=qs('[data-ar-detail]',root);
  const msg=qs('[data-msg]',pane);
  if (msg) {
    const fill=()=>{msg.value=core.reminderText(r,{tone:qs('[data-tone]',pane).value,iban});};
    fill();
    qs('[data-tone]',pane).onchange=fill;
  }
  const fresh=async()=>{
    const [data,latest,account]=await Promise.all([db.dumpAll(),db.metaGet(NOTES),db.metaGet('collect_iban')]);
    const current=collectionAgenda(data,{today:todayStr(),notes:latest||{}}).rows.find(x=>x.id===cid);
    if (!pane.isConnected || todayStr()!==today || stableStringify(r)!==stableStringify(current) ||
        stableStringify(n)!==stableStringify(latest?.[cid]||{}) || (account||'')!==iban)
      throw Error('Kayıtlar değişti. Yenileyip tutarı ve notu kontrol edin.');
  };
  const saveNote=async patch=>{
    await fresh();
    await db.metaTxn([NOTES],map=>({set:{[NOTES]:updateCollectionNote(map[NOTES]||{},cid,n,patch)}}));
    if (pane.isConnected) ctx.reload();
  };
  let busy=false;
  function bind(selector,fn) {
    const button=qs(selector,pane);
    if (button) button.onclick=async()=>{
      if (busy) return;
      busy=true;
      try { await fn(); }
      catch(e) { toast(e.message,'err'); }
      finally { busy=false; }
    };
  }
  bind('[data-wa]',async()=>{
    await fresh();
    window.open(core.waLink(c.phone,msg.value),'_blank','noopener');
  });
  bind('[data-share]',async()=>{await fresh();await shareText(msg.value);});
  bind('[data-sent]',async()=>{
    if (!await confirmDialog('Hatırlatma gönderildi mi?',c.name+' için yalnızca hatırlatma zamanı kaydedilecek.','Gönderdim')) return;
    await saveNote({reminded_at:new Date().toISOString()});
    toast('Hatırlatma işaretlendi','ok');
  });
  bind('[data-phone-save]',async()=>{
    const phone=qs('[data-phone]',pane).value.trim();
    if (!core.waPhone(phone)) throw Error('Telefon 05xx xxx xx xx biçiminde olmalı.');
    await fresh();
    await db.saveExisting('customers',c,{phone},'Tahsilat ekranından telefon eklendi');
    toast('Telefon kaydedildi','ok');
    ctx.reload();
  });
  bind('[data-psave]',async()=>{
    const patch=promisePatch(qs('[data-pdate]',pane).value,qs('[data-pamt]',pane).value,qs('[data-pnote]',pane).value,r.total);
    await saveNote(patch);
    toast('Ödeme sözü kaydedildi','ok');
  });
  bind('[data-pclear]',async()=>{
    if (!await confirmDialog('Ödeme sözü kaldırılsın mı?',c.name+' için söz tarihi ve tutarı kaldırılır. Takip notu korunur.','Sözü kaldır',true)) return;
    await saveNote({promise_date:'',promise_amount:''});
    toast('Söz kaldırıldı','ok');
  });
  return true;
}
