// Nakit tahmini ekranı (#/nakit): önümüzdeki 5 hafta para girişi / çıkışı, üç senaryo, en sıkışık hafta.
import { qs, esc, appbar, toast, notice, todayStr, trDate, promptDialog } from "./ui.js";

import {planHTML,bindPlan} from './cash-plan.js';
import {realDate} from './work-explorer.js';
import {stableStringify} from './core.js';
const tl = (n) => (Number(n) < 0 ? "−" : "") + Math.abs(Number(n)||0).toLocaleString("tr-TR",{minimumFractionDigits:2,maximumFractionDigits:2}) + " ₺";
const SYSTEM = "Sen küçük bir hafriyat/nakliye işletmesinin mali danışmanısın. Sana önümüzdeki haftaların hesaplanmış nakit tahmini (JSON) verilecek. Türkçe, sade, en fazla 6 kısa cümle yaz: en sıkışık hafta hangisi ve neden, hangi tahsilata öncelik verilmeli, hangi ödeme ertelenebilir/konuşulmalı. YALNIZ verilen rakamları kullan, yeni rakam üretme, toplama/çıkarma yapma. Kesin olmayan (tahmini) kalemleri kesin gibi anlatma.";

export async function screen(ctx) {
  if (ctx.parts[0] !== "nakit") return false;
  const { root, db } = ctx;
  const today = todayStr();
  const d = await db.dumpAll();
  const { cashForecast, forecastSummary, cashAmountInput } = await import("./cashflow-core.js");
  const coh = await db.metaGet("cash_on_hand"); // { amount, date }
  const F = cashForecast(d, { today, notes: (await db.metaGet("collect_notes")) || {}, cashOnHand: realDate(coh?.date)&&coh.date<=today ? coh.amount : null });
  // Keep legacy weekly comparisons available for past dated declarations.
  // The daily plan requires a fresh declaration, even for an explicit zero.
  const daily=coh?.date===today?F:{...F,start:null};
  const color = (n) => (n < 0 ? "#d9534f" : "inherit");
  const week = (w, i) => `<details class="card" style="padding:10px 12px" ${i === 0 ? "open" : ""}>
      <summary class="row between" style="cursor:pointer;list-style:none"><b>${i === 0 ? "Bu hafta" : i + 1 + ". hafta"} <span class="tiny muted">${trDate(w.from)} – ${trDate(w.to)}</span></b>
        <span style="font-weight:700;color:${color(F.start == null ? w.inSure + w.inEst - w.outSure - w.outEst : w.good)}">${F.start == null ? (w.inSure + w.inEst - w.outSure - w.outEst >= 0 ? "+" : "") + tl(w.inSure + w.inEst - w.outSure - w.outEst) : tl(w.good)}</span></summary>
      <div class="formgrid2" style="margin-top:6px">
        <div class="small">⬇ Giriş: <b>${tl(w.inSure)}</b>${w.inEst ? ` <span class="muted">+ ${tl(w.inEst)} tahmini</span>` : ""}</div>
        <div class="small">⬆ Çıkış: <b>${tl(w.outSure)}</b>${w.outEst ? ` <span class="muted">+ ${tl(w.outEst)} tahmini</span>` : ""}</div>
      </div>
      ${F.start != null ? `<div class="tiny muted" style="margin-top:4px">Hafta sonu kasa: normal ${tl(w.good)} · kötü senaryo <span style="color:${color(w.bad)}">${tl(w.bad)}</span><br><b data-cashflow-stress>Tahsilat gelmezse: ${tl(w.stress)}</b></div>` : ""}
      ${w.items.map((x) => `<div class="row between small${x.href ? " tap" : ""}" ${x.href ? `data-go="${esc(x.href)}"` : ""} style="padding:5px 0;border-top:1px solid var(--border)">
        <span>${x.dir === "in" ? "⬇" : "⬆"} ${esc(x.label)}${x.sure ? "" : ' <span class="tiny muted">(tahmini)</span>'}${x.late ? ' <span class="tiny" style="color:#d9534f">gecikmiş</span>' : ""}${x.sub ? `<br><span class="tiny muted">${esc(x.sub)}</span>` : ""}</span>
        <b style="white-space:nowrap;color:${x.dir === "in" ? "#2e9e6b" : "inherit"}">${x.dir === "in" ? "+" : "−"}${tl(x.amount)}</b></div>`).join("") || '<div class="tiny muted" style="margin-top:6px">Bu hafta bilinen hareket yok</div>'}
    </details>`;
  root.innerHTML = appbar("Nakit Akışı", "Ödeme planlama merkezi", {right:'<button class="btn sm" data-plan-refresh>Yenile</button>'}) + `
    <div class="cp-start">
      <div><strong>Kasa + banka</strong><small>${daily.start!=null?'Bugünkü beyan':coh?'Güncel beyan gerekli':'Kullanılabilir tutar'}</small></div>
      <button class="btn primary" data-coh>${daily.start==null?'Tutar gir':tl(daily.start)}</button>
    </div>
    ${coh && daily.start==null?notice('warn','Son beyan '+trDate(coh.date)+' · Bugün için doğrulanmadığından günlük bakiye hesaplanmadı.'):''}
    ${planHTML(daily,d)}
    <div class="section-title">Geniş tahmin · 5 hafta</div>
    ${F.start!=null&&daily.start==null?notice('warn','Bu bölüm eski tarihli beyanla karşılaştırma yapar. Güncel bakiye için tutarı doğrulayın.'):''}
    <p class="small muted">Bu bölüm senaryodan bağımsızdır. Normal tahmin tarihsiz alacakları da içerir. Kayıtlı vade ve sözler gecikmiş olsa bile tahsil edilecek varsayılır.</p>
    <section class="card" data-cashflow-stress-summary><h3>Tahsilat gecikirse</h3><p class="small">Bu stres senaryosunda ödeme sözü ve çek dahil gelecekteki bütün girişler sıfır; kayıtlı ve tahmini çıkışlar korunur. Borçları artırmaz, kayıt yazmaz.</p>${F.start!=null?`<b>En düşük tahmini bakiye: ${tl(F.lowStress.amount)}</b><p class="tiny muted">${trDate(F.lowStress.week.from)} haftası · ${coh?.date===today?'Bugünkü':'Eski tarihli'} nakit beyanından başlar. Eksik borçlar ve maliyetler kapsam dışındadır.</p>`:'<p class="small">Başlangıç nakdi bilinmediğinden bakiye gösterilmedi.</p>'}</section>
    ${F.reviews.length?`<section class="card" data-cashflow-review>${notice('warn',F.reviews.length+' kayıt kontrol bekliyor. Eksik / çelişkili borçlar sıfır sayılmadı; aşağıdaki tahmin bütün nakit ihtiyacını kapsamıyor.')} ${F.reviews.map(r=>`<a class="btn block" href="${esc(r.href)}">${esc(r.label)} · ${esc(r.reason)} →</a>`).join('')}</section>`:''}
    ${F.lateIn ? notice("info", `${tl(F.lateIn)} gecikmiş tahsilat geniş tahminde bu haftaya taşındı.`) : ""}
    <div class="formgrid2">
      <div class="card" style="margin:0;padding:10px"><div class="tiny muted">5 haftada giriş</div><b>${tl(F.totals.inSure)}</b><div class="tiny muted">+ ${tl(F.totals.inEst)} tahmini</div></div>
      <div class="card" style="margin:0;padding:10px"><div class="tiny muted">5 haftada çıkış</div><b>${tl(F.totals.outSure)}</b><div class="tiny muted">+ ${tl(F.totals.outEst)} tahmini</div></div>
    </div>
    ${F.weeks.map(week).join("")}
    <button class="btn block" data-ai style="margin-top:6px">🤖 Danışman yorumu (Gemini)</button>
    <div data-aiout></div>
    <div class="tiny muted" style="margin:8px 4px 80px">Kayıtlı vade / söz: taksitler, ödeme sözleri, çek/senet vadeleri, esnaf borçları, puantajdaki maaş kalanı, geçen seferki tutarıyla belge yenileme. Bunlar gerçekleşmiş tahsilat veya ödeme garantisi değildir. Kötü senaryo da kayıtlı söz / vade tahsilatını varsayar. Tahmini: vadesiz borçlar (belge +30 gün), sözü olmayan alacaklar, personel masrafı geri ödemesi, mazot / gider / bakım ortalamaları. Vergi, SGK primi, kredi taksidi kayıtlı değilse hesapta yoktur.</div>`;

  bindPlan(root.querySelector('[data-plan]'),daily);
  qs('[data-plan-refresh]',root).onclick=()=>ctx.reload();
  qs("[data-coh]", root).addEventListener("click", async () => {
    const v = await promptDialog("Elimdeki para", "Kullanılabilir kasa + banka (₺) · personeldeki para hariç", coh && Number.isFinite(coh.amount) ? String(coh.amount) : "");
    if (v === null) return;
    let n;try{n=cashAmountInput(v);}catch(e){return toast(e.message,'err');}
    try {
      await db.metaTxn(['cash_on_hand'],map=>{
        if (todayStr()!==today||stableStringify(map.cash_on_hand)!==stableStringify(coh??null))
          throw Error('Gün veya nakit beyanı değişti. Yenileyip tekrar kontrol edin.');
        return {set:{cash_on_hand:{amount:n,date:today}}};
      });
    } catch(e) { return toast(e.message,'err'); }
    ctx.reload();
  });
  qs("[data-ai]", root).addEventListener("click", async (ev) => {
    const b = ev.currentTarget, out = qs("[data-aiout]", root);
    if (daily.start==null) return toast('Önce bugünkü kasa ve banka toplamını doğrulayın.', 'err');
    if (!navigator.onLine) return toast("İnternet yok", "err");
    b.disabled = true; out.innerHTML = '<div class="muted small" style="margin:6px">Gemini yazıyor…</div>';
    try {
      const facts = forecastSummary(F);
      const { withModelFallback, geminiText } = await import("./ai-gemini.js");
      const { keepVerified } = await import("./day-summary.js");
      const txt = await withModelFallback(db, (o) => geminiText("Nakit tahmini (JSON):\n" + JSON.stringify(facts), { ...o, system: SYSTEM }));
      const k = keepVerified(txt, facts);
      out.innerHTML = `<div class="card" style="white-space:pre-wrap">${esc(k.text || "Doğrulanabilir bir yorum çıkmadı.")}</div>` + (k.dropped.length ? notice("warn", `${k.dropped.length} cümle kayıtlarda olmayan rakam içerdiği için çıkarıldı.`) : "");
    } catch (e) { out.innerHTML = notice("warn", e.message || String(e)); }
    b.disabled = false;
  });
  return true;
}
