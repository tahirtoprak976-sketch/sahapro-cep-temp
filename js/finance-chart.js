import {isPhysicalWork} from './work-role.js';
import {financeQuality} from './finance-quality.js';
import {customerPaidFuelUnknown} from './customer-paid-fuel.js';
import {pendingFuelSummary} from './historical-fuel.js';
import {workAmount,missingCustomerWorkPrice,workReviewContext} from './collect-core.js';
import { claimWorkResolution } from './hakedis-finance.js';
// Panodaki grafikler için saf hesaplar. Kayıt yazmaz, kullanıcıya gösterilecek özetleri üretir.
// Gelir = fiyatı girilmiş işlerin değeri (KDV durumu kayıttan bilinmediği için "iş değeri" denir),
// tahsilat = "Müşteriden Para Alındı" kasa kayıtları. Fiyatsız işler ayrıca sayılır; gizlenmez.
import { isActive, toKurus, fromKurus, todayStr, tankUnitCost } from "./core.js";
import { costRows } from "./costs-core.js";

// Mazotla ödenen işlerin ve müşterinin verdiği mazotun TL değeri: o tarihe kadarki depo alış ortalaması
// (yoksa Ayarlar'daki referans litre fiyatı). Fiyat bilinmiyorsa 0 sayılır ve ayrıca işaretlenir.
export function fuelPrice(data, date, ref = null) {
  return tankUnitCost(data.fuel_tank_movements || [], date) ?? tankUnitCost(data.fuel_tank_movements || []) ?? (Number(ref) > 0 ? Number(ref) : null);
}

const monthKey = (d) => String(d || "").slice(0, 7);
export function lastMonths(today = todayStr(), n = 6) {
  const [y, m] = today.split("-").map(Number);
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const t = new Date(y, m - 1 - i, 1);
    out.push(`${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}
const TR_MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
export const monthLabel = (k) => TR_MONTHS[Number(k.slice(5, 7)) - 1] + " " + k.slice(2, 4);

export function monthlySeries(data, opts = {}) {
  const today=opts.today||todayStr();
  return financialBuckets(data,lastMonths(today,opts.months||6),opts);
}
export function financePeriodSummary(data,opts={}){
  return financialBuckets(data,["period"],opts,()=>"period")[0];
}
function financialBuckets(data,keys,opts={},keyOf=monthKey){
  const today=opts.to||opts.today||todayStr(),from=opts.from||"";
  const inRange=date=>!!date && date<=today && (!from||date>=from);
  const rows = new Map(
    keys.map((k) => [k, { key: k, label: k==="period"?"Dönem":monthLabel(k), work: 0, collected: 0, expense: 0, fuel: 0, maint: 0, esnaf: 0, dump: 0, pay: 0, unpriced: 0, works: 0, fuelPay: 0, fuelPayL: 0, fuelPayUnvalued: 0, fuelGotL: 0 }]),
  );
  const {internal,billed}=workReviewContext(data);
  for (const w of data.work_records || []) {
    if (!isActive(w) || !inRange(w.date)) continue;
    const r = rows.get(keyOf(w.date));
    if (!r) continue;
    r.works+=Number(isPhysicalWork(w));
    if (claimWorkResolution(data, w).issue) r.financialReview = (r.financialReview || 0) + 1;
    if (!internal.has(w.customer_id) && missingCustomerWorkPrice(w,billed.has(w.id))) r.unpriced++;
    r.work += toKurus(workAmount(w, data));
    // Ücreti mazotla ödenen iş (ör. Kılıç): TL gelir SAYILMAZ, yalnız hak edilen litre tutulur.
    // Müşterinin verdiği mazot da araca konunca masraf sayılmaz (kasadan para çıkmaz). İkisi litre hesabında izlenir.
    const L = Number(w.customer_fuel_allowance_l) || 0;
    if (L > 0) r.fuelPayL += L;
  }
  for (const c of data.cash_records || []) {
    if (!isActive(c) || !inRange(c.date) || c.cash_type !== "Müşteriden Para Alındı") continue;
    const r = rows.get(keyOf(c.date));
    if (r) r.collected += toKurus(c.amount);
  }
  // Use the exact same recognized costs as Masraflar; receipt-linked expenses cannot recur.
  const kinds = {gider:'expense',yakit:'fuel',bakim:'maint',esnaf:'esnaf',dokum:'dump',personel:'pay'};
  for (const cost of costRows(data,{from,to:today,fuelRefPrice:opts.fuelRefPrice})) {
    const r = rows.get(keyOf(cost.date));
    if (!r) continue;
    r[kinds[cost.kind]] += toKurus(cost.amount);
    if (cost.kind === 'dokum') {
      r.dumpConfirmed = (r.dumpConfirmed || 0) + toKurus(cost.confirmed_amount || 0);
      r.dumpEstimated = (r.dumpEstimated || 0) + toKurus(cost.remaining_estimated_amount || 0);
      if (cost.unverified) r.dumpUnverified = (r.dumpUnverified || 0) + 1;
      if (cost.remaining_estimated_amount == null) r.dumpUnknown = (r.dumpUnknown || 0) + 1;
    }
  }
  for (const f of data.fuel_records || []) {
    if (!isActive(f) || !inRange(f.date) || f.fuel_source !== 'Müşteri Verdi') continue;
    const r = rows.get(keyOf(f.date)); if (r) r.fuelGotL += Number(f.liters) || 0;
  }
  for (const f of pendingFuelSummary(data,{from,to:today}).rows) {
    const r=rows.get(keyOf(f.date)); if(!r)continue;
    r.fuelPending=(r.fuelPending||0)+1; r.fuelPendingLiters=(r.fuelPendingLiters||0)+(Number(f.liters)||0);
  }
  for(const f of customerPaidFuelUnknown(data,{from,to:today})){const r=rows.get(keyOf(f.date));if(r)r.fuelCostUnknown=(r.fuelCostUnknown||0)+1;}
  return [...rows.values()].map((r) => {
    const quality=financeQuality(data,{from:r.key==='period'?from:r.key+'-01',to:r.key==='period'?today:(r.key<today.slice(0,7)?todayStr(new Date(Number(r.key.slice(0,4)),Number(r.key.slice(5,7)),0)):today),today:opts.today||today});
    const incomplete=!!(r.fuelPending||r.dumpUnknown||r.dumpUnverified||r.fuelCostUnknown||quality.costIncomplete);
    return ({
    ...r,
    work: fromKurus(r.work),
    dump: fromKurus(r.dump),
    dumpConfirmed: fromKurus(r.dumpConfirmed || 0),
    dumpEstimated: fromKurus(r.dumpEstimated || 0),
    pay: fromKurus(r.pay),
    maint: fromKurus(r.maint),
    esnaf: fromKurus(r.esnaf),
    collected: fromKurus(r.collected),
    expense: fromKurus(r.expense),
    fuel: fromKurus(r.fuel),
    cost: fromKurus(r.expense + r.fuel + r.maint + r.esnaf + r.dump + r.pay),
    fuelPay: fromKurus(r.fuelPay),
    fuelPayL: Math.round(r.fuelPayL * 10) / 10,
    fuelGotL: Math.round(r.fuelGotL * 10) / 10,
    // tahmini kâr = fiyatlı (parayla) iş değeri − masraflar; mazotla ödenen işler litre olarak ayrı (fuelPayL / fuelGotL)
    quality,
    recordedDifference: fromKurus(r.work-r.expense-r.fuel-r.maint-r.esnaf-r.dump-r.pay),
    resultIncomplete: incomplete||!!r.financialReview||quality.vatUnknown.length>0,
    costIncomplete: incomplete,
    profit: (incomplete || r.financialReview || quality.vatUnknown.length) ? null : quality.netResult,
  });});
}

// Son N gün araç başına iş sayısı, yakıt (Lt) ve maliyet (gider + yakıt ₺)
export function vehicleSeries(data, opts = {}) {
  const today = opts.today || todayStr();
  const days = opts.days || 30;
  const from = new Date(today + "T12:00:00");
  from.setDate(from.getDate() - days + 1);
  const fromS = todayStr(from);
  const inRange = (r) => isActive(r) && r.date >= fromS && r.date <= today;
  const rows = new Map();
  const get = (id) => {
    if (!id) return null;
    if (!rows.has(id)) rows.set(id, { id, works: 0, liters: 0, cost: 0 });
    return rows.get(id);
  };
  for (const w of data.work_records || []) if (isPhysicalWork(w)&&inRange(w)) { const r = get(w.vehicle_id); if (r) r.works+=Number(isPhysicalWork(w)); }
  for (const f of data.fuel_records || [])
    if (inRange(f)) {
      const r = get(f.vehicle_id);
      if (r) {
        r.liters += Number(f.liters) || 0;
        if (!(f.fuel_source === "Müşteri Verdi" && !(Number(f.total) > 0))) r.cost += toKurus(f.total);
      }
    }
  for (const e of data.expense_records || []) if (inRange(e)) { const r = get(e.vehicle_id); if (r) r.cost += toKurus(e.amount); }
  for(const f of pendingFuelSummary(data,{from:fromS,to:today}).rows){const r=get(f.vehicle_id);if(r){r.fuelPending=(r.fuelPending||0)+1;r.fuelPendingLiters=(r.fuelPendingLiters||0)+(Number(f.liters)||0);r.costIncomplete=true;}}
  for(const f of customerPaidFuelUnknown(data,{from:fromS,to:today})){const r=get(f.vehicle_id);if(r){r.fuelCostUnknown=(r.fuelCostUnknown||0)+1;r.costIncomplete=true;}}
  const name = (id) => {
    const v = (data.vehicles || []).find((x) => x.id === id);
    return v ? v.plate || v.name : "—";
  };
  return [...rows.values()]
    .map((r) => ({ ...r, name: name(r.id), cost: fromKurus(r.cost) }))
    .sort((a, b) => b.cost - a.cost || b.works - a.works);
}
