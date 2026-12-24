import {isPhysicalWork,isBillingOnly} from './work-role.js';
import {customerPaidFuelUnknown} from './customer-paid-fuel.js';
import {costCompleteness, dumpCostIncomplete} from './cost-completeness.js';
import {pendingFuelSummary} from './historical-fuel.js';
// İş sözleşmesi panosu için maliyet ve kârlılık — SAF hesap, kayıt yazmaz. Tüm giderler TAHMİNDİR ve yöntemiyle döner:
// • Mazot: aracın son 90 gün sefer/saat başı litresi (yoksa aynı tür araçlar) × o günkü mazot litre fiyatı (fuelPerUnit, fuelPriceAt).
// • İşçilik: şoför/operatörün günlük maliyeti (yevmiye ya da aylık maaş ÷ 26 iş günü) × o gün bu işe ayırdığı pay (o günkü kayıtlarının oranı).
// • Döküm: kayıtlardaki döküm ücreti (dumpFee). • Diğer: bu şantiyeye yazılmış giderler (expense_records.site_id).
// Gelir NET (KDV hariç) karşılaştırılır: KDV gelir değildir.
import { isActive, todayStr, addDays, fromKurus, toKurus } from "./core.js";
import {realDate} from "./work-explorer.js";
import { fuelPerUnit } from "./quote-core.js";
import { fuelPriceAt } from "./price-health.js";
import { dumpFee } from "./dump-fees.js";
import { linkedDumpExpenseIds } from "./dump-ledger-core.js";
import { dealOf, dealMoney } from "./job-core.js";

const live = (d, s) => (d?.[s] || []).filter(isActive);
const r0 = (n) => Math.round(Number(n) || 0);
const r1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
const netOf = (w) => {
  const p = w.price_snapshot; if (!p) return 0;
  const a = Number(p.amount ?? Number(p.unit_price) * Number(w.quantity));
  if (!(Number.isFinite(a) && a > 0)) return 0;
  const r = Number(p.kdv_rate ?? 20) || 0;
  return p.kdv_included ? a / (1 + r / 100) : a;
};
export const WORKDAYS = 26;
export function dailyCost(p) {
  if (!p) return null;
  if (Number(p.daily_wage) > 0) return { tl: Number(p.daily_wage), basis: "yevmiye" };
  if (Number(p.salary) > 0) return { tl: Number(p.salary) / WORKDAYS, basis: `aylık maaş ÷ ${WORKDAYS} gün` };
  return null;
}

// A customer receipt may cover several sites. Only an explicit settlement
// against a finalized, single-site claim is attributable here. Never post money.
function siteSettlements(d, site, today) {
  const rows = key => live(d, key).filter(x => x.status !== "İptal");
  const index = key => new Map(rows(key).map(x => [x.id, x]));
  const work = index("work_records"), claims = index("hakedis"), receipts = index("cash_records");
  const plans = rows("receivable_plans"), splits = rows("settlement_allocations");
  const cid = site.customer_id, start = site.deal?.start_date;
  const positive = n => Number(n)>0 && Number.isSafeInteger(toKurus(n)) && toKurus(n)>0;
  const used = new Map();
  for (const a of splits) {
    const sum = used.get(a.receipt_id) ?? 0;
    used.set(a.receipt_id, positive(a.amount) ? sum + toKurus(a.amount) : Infinity);
  }
  let total = 0, review = false;
  for (const plan of plans) {
    if (!cid || plan.customer_id !== cid) continue;
    const allocations = splits.filter(a => a.plan_id === plan.id);
    if (!allocations.length) continue;
    const h = claims.get(plan.hakedis_id);
    const items = h?.items, parts = plan.installments;
    if (!h || h.status !== "Kesinleşti" || h.customer_id !== cid ||
        !Array.isArray(items) || !items.length || (h.site_id && h.site_id !== site.id) ||
        !items.every(item => {
          const w = work.get(item?.work_record_id);
          return w && w.customer_id === cid && w.site_id === site.id &&
            (!item.site_id || item.site_id === site.id) && realDate(w.date) && w.date >= start && w.date <= today;
        })) continue;
    if (allocations.some(a=>!a.id)||new Set(allocations.map(a=>a.id)).size!==allocations.length||
        plans.filter(p=>p.hakedis_id===h.id).length !== 1 ||
        !Array.isArray(parts) || !parts.length || !positive(h.grand_total) ||
        parts.some(i=>!i?.id || !positive(i.amount)) ||
        new Set(parts.map(i=>i.id)).size !== parts.length ||
        parts.reduce((n,i)=>n+toKurus(i.amount),0)!==toKurus(h.grand_total)) {
      review = true;
      continue;
    }
    const remaining = new Map(parts.map(i=>[i.id,toKurus(i.amount)]));
    let sum = 0;
    const valid = allocations.every(a => {
      const r = receipts.get(a.receipt_id);
      if (!r || r.cash_type !== "Müşteriden Para Alındı" || r.customer_id !== cid ||
          a.customer_id !== cid || !realDate(r.date) || r.date !== a.date ||
          !positive(r.amount) || used.get(r.id) > toKurus(r.amount) ||
          !remaining.has(a.installment_id) || !positive(a.amount)) return false;
      const left = remaining.get(a.installment_id) - toKurus(a.amount);
      remaining.set(a.installment_id, left);
      if (r.date >= start && r.date <= today) sum += toKurus(a.amount);
      return left >= 0;
    });
    if (valid) total += sum;
    else review = true;
  }
  return { sitePaid: fromKurus(total), settlementReview: review };
}

export function jobCosts(d, site, rep, { today = todayStr(), fuelRef = null } = {}) {
  const D = dealOf(site);
  const financialWorks = live(d, "work_records").filter(w=>w.site_id===site.id&&w.customer_id===site.customer_id);
  const works = financialWorks.filter(isPhysicalWork);
  const pendingFuel=pendingFuelSummary({pending_fuel_records:(d.pending_fuel_records||[]).filter(f=>works.some(w=>w.vehicle_id===f.vehicle_id))},{from:[works.map(w=>w.date).filter(Boolean).sort()[0]||today,addDays(today,-90)].sort()[0],to:today});
  const vehicles = Object.fromEntries(live(d, "vehicles").map((v) => [v.id, v]));
  const people = Object.fromEntries(live(d, "personnel").map((p) => [p.id, p]));
  // ---- Mazot
  const perCache = {};
  const per = (vid, unit) => (perCache[vid + unit] ??= ["Sefer", "Saat"].includes(unit) ? fuelPerUnit(d, { vehicle_id: vid, unit, today }) : null);
  let fuelL = 0, fuelTL = 0, fuelMissing = 0, priceMissing = 0, unsupported = 0;
  const byVeh = {};
  for (const w of works) {
    const q = Number(w.quantity) || 0, f = per(w.vehicle_id, w.unit);
    const vb = (byVeh[w.vehicle_id || ""] ||= { vehicle: vehicles[w.vehicle_id]?.name || "—", sefer: 0, saat: 0, yev: 0, L: 0, tl: 0 });
    if (w.unit === "Sefer") vb.sefer += q; else if (w.unit === "Saat") vb.saat += q; else if (w.unit === "Yevmiye") vb.yev += q;
    if (!f || !(f.per > 0) || !(q > 0)) {
      if (["Sefer", "Saat"].includes(w.unit) && q > 0) fuelMissing += q;
      else unsupported++;
      continue;
    }
    const L = f.per * q, price = fuelPriceAt(d, w.date || today, fuelRef) || 0;
    if (!(price > 0)) { priceMissing++; fuelL += L; vb.L += L; continue; }
    fuelL += L; fuelTL += L * price; vb.L += L; vb.tl += L * price;
  }
  // ---- İşçilik (kişi-gün payı)
  const personOf = (w) => w.personnel_id || vehicles[w.vehicle_id]?.assignee_id || null;
  const dayAll = {}; // kişi|gün → tüm kayıt sayısı
  for (const w of live(d, "work_records").filter(isPhysicalWork)) { const p = personOf(w); if (p && w.date) dayAll[p + "|" + w.date] = (dayAll[p + "|" + w.date] || 0) + 1; }
  const dayJob = {};
  for (const w of works) { const p = personOf(w); if (p && w.date) dayJob[p + "|" + w.date] = (dayJob[p + "|" + w.date] || 0) + 1; }
  let laborTL = 0, laborDays = 0, laborMissing = 0;
  for (const [k, n] of Object.entries(dayJob)) {
    const [pid] = k.split("|"), c = dailyCost(people[pid]);
    const share = n / (dayAll[k] || n);
    laborDays += share;
    if (c) laborTL += c.tl * share; else laborMissing += 1;
  }
  const noPerson = works.filter((w) => !personOf(w)).length;
  // ---- Döküm ve diğer giderler
  let dumpTL = 0, dumpEst = false, dumpUnknown = 0;
  for (const w of works) {
    try {
      const f = dumpFee(d, w);
      if (dumpCostIncomplete(f)) dumpUnknown++;
      if (Number.isFinite(f?.amount)) { dumpTL += f.amount; if (f.estimated || f.provisional) dumpEst = true; }
    } catch { dumpUnknown++; } // A failed projection is unknown, never a zero-cost success.
  }
  const completeness = costCompleteness({ pendingFuel: pendingFuel.count, dumpUnknown, fuelUnknown:customerPaidFuelUnknown(d,{to:today}).filter(f=>works.some(w=>w.vehicle_id===f.vehicle_id)&&f.date>=[works.map(w=>w.date).filter(Boolean).sort()[0]||today,addDays(today,-90)].sort()[0]).length });
  const dumpLinked = linkedDumpExpenseIds(d);
  const exp = live(d, "expense_records").filter((e) => e.site_id === site.id && !e.dump_deposit && !dumpLinked.has(e.id));
  const otherTL = exp.reduce((n, e) => n + (Number(e.amount ?? e.total) || 0), 0);
  const gaps = [
    !works.length && "fiilî iş kaydı yok",
    !pendingFuel.count && fuelMissing > 0 && "mazot ortalaması eksik",
    priceMissing > 0 && "mazot litre fiyatı eksik",
    unsupported > 0 && "iş birimi için yakıt gideri doğrulanamadı",
    (laborMissing || noPerson) && "işçilik eksik",
    exp.some(e => (e.amount ?? e.total) == null || (e.amount ?? e.total) === "" || !Number.isFinite(Number(e.amount ?? e.total))) && "gider tutarı eksik",
  ].filter(Boolean);
  if (gaps.length) {
    completeness.costIncomplete = true;
    completeness.costIncompleteReason = [completeness.costIncompleteReason, ...gaps].filter(Boolean).join(" · ");
  }
  // ---- Gelir (net)
  const revenueIncomplete = D?.basis === "m³" && !D.measurement && !!rep.estimationIncomplete;
  const revenueIncompleteReason = revenueIncomplete ? (rep.tonnageUnknown ? "tonaj kapsamı doğrulanmadı" : "metraj tahmini eksik") : "";
  const unpriced = rep.extras?.unpriced > 0 || (D?.basis === "Sefer" && financialWorks.some(w=>!w.job_extra && w.price_snapshot?.amount == null && w.price_snapshot?.unit_price == null));
  const profitIncomplete = completeness.costIncomplete || revenueIncomplete || unpriced;
  const profitIncompleteReason = [completeness.costIncompleteReason, revenueIncompleteReason, unpriced && "iş fiyatı eksik"].filter(Boolean).join("; ");
  let revenue = 0, revenueBasis = "", revenueEst = false;
  if (D?.basis === "Götürü") { revenue = dealMoney(D, 1).net; revenueBasis = "sözleşme bedeli"; }
  else if (D?.basis === "m³") {
    if (D.measurement) { revenue = Number(D.measurement.net) || 0; revenueBasis = "ölçülen metraj"; }
    else if (!revenueIncomplete && rep.est > 0) { revenue = dealMoney(D, rep.est).net; revenueBasis = "tahmini m³ × fiyat"; revenueEst = true; }
  } else { revenue = financialWorks.filter((w) => !w.job_extra).reduce((n, w) => n + netOf(w), 0); revenueBasis = "sefer tutarları"; }
  const extras = financialWorks.filter((w) => w.job_extra).reduce((n, w) => n + netOf(w), 0);
  const scrap = Number(rep.scrap) || 0;
  const income = revenue + extras + scrap;
  const cost = fuelTL + laborTL + dumpTL + otherTL;
  const profit = income - cost;
  // ---- Tahsilat ilerlemesi (brüt, müşterinin bu tarihten beri tüm ödemeleri)
  const billedGross = (D?.charge?.gross || D?.measurement?.gross || 0) + financialWorks.filter((w) => w.job_extra).reduce((n, w) => { const p = w.price_snapshot; const a = Number(p?.amount ?? 0) || 0; const r = Number(p?.kdv_rate ?? 20) || 0; return n + (p?.kdv_included ? a : a * (1 + r / 100)); }, 0)
    + (D?.basis === "Sefer" ? financialWorks.filter((w) => !w.job_extra).reduce((n, w) => { const p = w.price_snapshot; const a = Number(p?.amount ?? 0) || 0; const r = Number(p?.kdv_rate ?? 20) || 0; return n + (p?.kdv_included ? a : a * (1 + r / 100)); }, 0) : 0);
  // ---- Günlük seri (son 30 gün içinde, başlangıçtan bu yana)
  const start = D?.start_date || works.map((w) => w.date).filter(Boolean).sort()[0] || today;
  const first = start > addDays(today, -29) ? start : addDays(today, -29);
  const days = [];
  for (let t = first; t <= today && days.length < 31; t = addDays(t, 1)) days.push({ date: t, sefer: 0, saat: 0 });
  for (const w of works) { const x = days.find((y) => y.date === w.date); if (!x) continue; if (w.unit === "Sefer") x.sefer += Number(w.quantity) || 0; if (w.unit === "Saat") x.saat += Number(w.quantity) || 0; }
  const workDays = new Set(works.map((w) => w.date).filter(Boolean)).size;
  const m3 = rep.measured || (!rep.estimationIncomplete && rep.est) || 0;
  const warnings = [];
  if (revenueIncomplete) warnings.push(`${revenueIncompleteReason}; bilinen metraj ara toplamından gelir veya kâr hesaplanmadı`);
  if(pendingFuel.count)warnings.push(pendingFuel.warning);
  if (dumpUnknown) warnings.push(`${dumpUnknown} işte döküm maliyeti veya kalan tahmin doğrulanmadı; bilinen gider ara toplamı gösteriliyor, kâr hesaplanamadı`);
  if (fuelMissing) warnings.push(`${r1(fuelMissing)} sefer/saat için aracın mazot ortalaması yok (son 90 günde yeterli yakıt kaydı yok) — mazot gideri eksik`);
  if (laborMissing) warnings.push(`${laborMissing} kişi-günde şoför/operatörün ücreti girilmemiş — işçilik eksik (Personel kartından yevmiye ya da maaş girin)`);
  if (noPerson) warnings.push(`${noPerson} kayıtta şoför/operatör yok ve araçta zimmetli personel yok — işçilik hesaplanmadı`);
  if (rep.extras?.unpriced) warnings.push(`${rep.extras.unpriced} ekstra işin fiyatı yok — gelire girmedi`);
  if (rep.suspect) warnings.push(`${rep.suspect} kayıtta fiş tonu olağan dışı — tahmini m³ yanlış olabilir`);
  if (D?.basis === "m³" && !D.measurement && revenueEst) warnings.push("Gelir tahmini m³'e göre; kesin gelir ölçüm girilince belli olur");
  return {
    income: revenueIncomplete ? null : r0(income), revenue: revenueIncomplete ? null : r0(revenue), revenueBasis, revenueEst, revenueIncomplete, revenueIncompleteReason, profitIncomplete, profitIncompleteReason, extras: r0(extras), scrap: r0(scrap),
    costs: [
      { key: "mazot", incomplete: !!(fuelMissing || priceMissing || unsupported), label: "Mazot", tl: r0(fuelTL), note: `${r0(fuelL)} L · aracın son 90 gün ortalaması × litre fiyatı`, est: true },
      { key: "iscilik", incomplete: !!(laborMissing || noPerson), label: "İşçilik", tl: r0(laborTL), note: `${r1(laborDays)} kişi-gün · yevmiye ya da maaş ÷ ${WORKDAYS}`, est: true },
      { key: "dokum", label: "Döküm", tl: r0(dumpTL), note: dumpEst ? "kayıtlardaki döküm ücreti (bir kısmı tahmini ton)" : "kayıtlardaki döküm ücreti", est: dumpEst },
      { key: "diger", label: "Diğer giderler", tl: r0(otherTL), note: `${exp.length} gider bu şantiyeye yazılmış`, est: false },
    ],
    pendingFuel, dumpUnknown, ...completeness, cost: r0(cost), knownCostSubtotal: r0(cost), profit: profitIncomplete ? null : r0(profit), margin: !profitIncomplete && income > 0 ? Math.round((profit / income) * 100) : null,
    costPerM3: !completeness.costIncomplete && m3 > 0 ? r0(cost / m3) : null, profitPerM3: !profitIncomplete && m3 > 0 ? r0(profit / m3) : null, m3,
    billedGross: r0(billedGross), paid: rep.paid || 0, ...siteSettlements(d,site,today),
    targetGross: r0(billedGross || (D?.basis === "m³" && !revenueIncomplete && rep.est > 0 ? dealMoney(D, rep.est).gross : 0)), targetEst: !billedGross && D?.basis === "m³" && !revenueIncomplete && rep.est > 0, workDays, tripsPerDay: workDays ? r1(rep.trips / workDays) : null,
    vehicles: Object.values(byVeh).map((v) => ({ ...v, L: r0(v.L), tl: r0(v.tl) })).sort((a, b) => b.tl - a.tl || b.sefer - a.sefer),
    days, warnings, fuelL: r0(fuelL),
  };
}
