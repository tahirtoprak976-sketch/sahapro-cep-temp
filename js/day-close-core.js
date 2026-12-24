import {isPhysicalWork} from './work-role.js';
import {pendingFuelSummary} from './historical-fuel.js';
// "Günü kapat" kontrolü — SAF katman. Akşam tek listede: bugün eksik kalanlar + biriken açıklar.
// Her madde ilgili kayda gider (href). Yalnız işlem gerektiren maddeler; bilgi amaçlı olanlar "info".
import { isActive, addDays, TRUCK_TYPES } from "./core.js";
import { workAmount } from "./collect-core.js";
import { isRoadVehicle } from "./maint-core.js";
import { loadTon } from "./dump-fees.js";
import { resolveWorkTonnage } from "./work-tonnage.js";
import { invoiceQueue } from "./invoice-core.js";
import { integrityCheck } from "./integrity-core.js";

import {workReviewContext,missingCustomerWorkPrice} from './collect-core.js';
import {customerFuelStatement,fuelLitersText} from './customer-fuel-statement.js';
import {historyWorkKey} from './history-core.js';
import {ticketKey} from './assistant-docs.js';
import {realDate} from './work-explorer.js';

export function heldCustomerCash(data,date) {
  return live(data,'cash_records').filter(c=>c.cash_type==='Müşteriden Para Alındı' &&
    (!realDate(c.date)||c.date<=date) && ['PERSONELDE','TESLIM_BILDIRILDI'].includes(c.cash_status));
}

// Same work and ticket can match more than one rule. Show each connected group once.
function similarWork(works, tickets) {
  const owner=new Map(), parent=new Map();
  function root(row) {
    while(parent.has(row)) row=parent.get(row);
    return row;
  }
  function join(key,row) {
    const first=owner.get(key);
    if (!first) owner.set(key,row);
    else if (root(row)!==root(first)) parent.set(root(row),root(first));
  }
  const groups=new Map();
  for(const w of works) {
    if(w.vehicle_id && w.customer_id && w.unit && Number(w.quantity)>0)
      join('work:'+historyWorkKey({...w,personnel_id:''}),w);
    for(const no of tickets.get(w.id)||[]) if(no.length>=3) join('slip:'+no,w);
  }
  for(const w of works) {
    const first=root(w);
    if(!groups.has(first)) groups.set(first,[]);
    groups.get(first).push(w);
  }
  return [...groups.values()].filter(rows=>rows.length>1);
}

export function controlRows(d,date) {
  if(!realDate(date))throw Error('Geçerli bir gün seçin.');
  const works=live(d,'work_records').filter(w=>isPhysicalWork(w)&&w.date===date);
  const {internal,billed}=workReviewContext(d);
  const priceMissing=w=>!internal.has(w.customer_id)&&missingCustomerWorkPrice(w,billed.has(w.id));
  const unpriced=works.filter(priceMissing);
  const yard=new Set(live(d,'dump_sites').filter(s=>s.own_yard).map(s=>s.id));
  const tickets=[], numbers=new Map();
  for(const w of works) numbers.set(w.id,new Set([ticketKey(w.slip_no)].filter(Boolean)));
  for(const doc of live(d,'documents')) {
    if(doc.category!=='Döküm Fişi'||doc.status==='İptal') continue;
    const id=doc.owner_type==='work'?doc.owner_id:doc.work_record_id;
    if(doc.work_record_id && doc.work_record_id!==id) continue;
    const no=ticketKey(doc.doc_no);
    if(no)numbers.get(id)?.add(no);
  }
  for(const w of works) {
    if(yard.has(w.dump_site_id) || !['Sefer','Ton'].includes(w.unit) ||
       !(w.dump_site_id||w.dump_area||TRUCK_TYPES.includes(w.work_type)))continue;
    const have=numbers.get(w.id).size;
    const need=w.unit==='Sefer' && Number.isSafeInteger(Number(w.quantity)) && w.quantity>0?Number(w.quantity):1;
    if(have<need)tickets.push({work:w,missing:need-have,have,need});
  }
  const fuel=[], customers=new Map(live(d,'customers').map(c=>[c.id,c]));
  const ids=new Set();
  for(const w of live(d,'work_records'))if(w.customer_fuel_allowance_l!=null)ids.add(w.customer_id);
  for(const f of live(d,'fuel_records'))if(f.fuel_source==='Müşteri Verdi')ids.add(f.customer_id);
  for(const m of live(d,'fuel_tank_movements'))if(m.customer_id&&m.move_type==='GİRİŞ')ids.add(m.customer_id);
  let positive=0, negative=0, unknown=false;
  for(const id of ids) {
    const customer=customers.get(id);
    const s=customerFuelStatement(d,id,{today:date,to:date});
    const balance=customer?s.current_balance_l:null;
    if(balance===0)continue;
    if(balance==null)unknown=true;
    else if(balance>0)positive+=Math.round(balance*1000);
    else negative+=Math.round(-balance*1000);
    fuel.push({customer,balance});
  }
  return {works,unpriced,tickets,similar:similarWork(works,numbers),cash:heldCustomerCash(d,date),
    fuel,earned:unknown?null:positive/1000,excess:unknown?null:negative/1000};
}

const live = (d, s) => (d[s] || []).filter(isActive);
const num = (n) => Number(n || 0).toLocaleString("tr-TR", { maximumFractionDigits: 1 });
const tl = n => Number.isFinite(Number(n)) && n!=null && String(n).trim()!=="" ?
  Number(n).toLocaleString("tr-TR", {maximumFractionDigits:2})+" ₺":"Tutar doğrulanamadı";
const OFF_EVENTS = ["İzin", "Rapor", "Devamsızlık", "Çalıştı", "Yarım Gün"];

// attCount: { "work:<id>": n, "expense:<id>": n } — eklerin sayısı (DB'den hazırlanır)
export function dayCloseChecks(d, { date, attCount = {} } = {}) {
  const items = [];
  const push = (kind, group, text, sub, href) => items.push({ kind, group, text, sub: sub || "", href: href || "" });
  const pendingFuel=pendingFuelSummary(d,{from:date,to:date});
  if(pendingFuel.count)push("warn","Yakıt mutabakatı",pendingFuel.warning,"Bekleyen kayıtlar gerçek stok / maliyet değildir.","#/depo");
  const nm = (s, id) => (id ? live(d, s).find((r) => r.id === id)?.name || "" : "");
  const internal = new Set(live(d, "customers").filter((c) => c.internal).map((c) => c.id));
  const works = live(d, "work_records").filter(isPhysicalWork);
  const controls=controlRows(d,date);
  const today=controls.works;
  const ticketMissing=new Set(controls.tickets.map(x=>x.work.id));
  const missing=new Set(controls.unpriced);
  const {billed}=workReviewContext(d);
  const dow = new Date(date + "T12:00:00").getDay();

  // ---- Bugün ----
  if (!today.length) push("info", "Bugün", "Bugün hiç iş kaydı yok", dow === 0 ? "Pazar" : "Çalışma olduysa şoför mesajlarını işleyin", "#/akilli-asistan");
  for (const w of today) {
    const label = `${nm("vehicles", w.vehicle_id) || "Araç ?"} · ${nm("customers", w.customer_id) || "müşteri ?"} · ${num(w.quantity)} ${String(w.unit || "").toLocaleLowerCase("tr-TR")}`;
    const miss = [];
    if (!w.customer_id) miss.push("müşteri");
    if (!w.vehicle_id) miss.push("araç");
    if (missing.has(w)) miss.push("fiyat");
    if (ticketMissing.has(w.id)) miss.push("döküm fişi");
    if (miss.length) push("warn", "Bugün", `Eksik: ${miss.join(", ")}`, label, "#/isler/" + w.id);
  }
  // Tonaj: aracın taşıyabileceğinden fazla (yanlış fiş ya da aşırı yük) ve aynı fiş no iki kez
  for (const w of today.filter((w) => Number(w.tonnage) > 0)) {
    const v = live(d, "vehicles").find((x) => x.id === w.vehicle_id);
    const cap = loadTon(v), weight = resolveWorkTonnage(w);
    if (weight.uncertain) push("warn", "Bugün", weight.reason, "Kayıttaki tonaj kapsamını teyit edin; sefer başı yük çıkarılmadı", "#/isler/" + w.id);
    if (cap > 0 && weight.perTripTon > cap * 1.15) push("warn", "Bugün", `Tonaj yüksek: ${num(weight.perTripTon)} ton/sefer`, `${v?.name || "Araç"} ~${cap} ton taşır — fiş yanlış okunmuş ya da aşırı yük olabilir`, "#/isler/" + w.id);
  }
  const slipKey = (w) => String(w.slip_no || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  for (const w of today.filter((w) => slipKey(w).length >= 3)) {
    const other = works.find((x) => x.id !== w.id && slipKey(x) === slipKey(w) && (x.dump_site_id || "") === (w.dump_site_id || "") && x.date <= date && x.date >= addDays(date, -60));
    if (other && (other.date !== date || w.id < other.id)) push("warn", "Bugün", `Aynı fiş no iki işte: ${w.slip_no}`, `${other.date === date ? "bugün" : other.date} tarihli başka bir işte de var — iki kez işlenmiş olabilir`, "#/isler/" + w.id);
  }
  for (const f of live(d, "fuel_records").filter((f) => f.date === date)) {
    const v = live(d, "vehicles").find((x) => x.id === f.vehicle_id);
    if (!v) continue;
    const road = isRoadVehicle(v);
    if (road ? !(Number(f.km) > 0) : !(Number(f.machine_hours) > 0))
      push("info", "Bugün", `Yakıtta ${road ? "km" : "makine saati"} yok`, `${v.name} · ${num(f.liters)} L — bakım takvimi için yazın`, "#/yakit/" + f.id);
  }
  for (const e of live(d, "expense_records").filter((e) => e.date === date && Number(e.amount) > 0 && !attCount["expense:" + e.id]))
    push("info", "Bugün", "Fişsiz gider", `${e.category || "Gider"} · ${tl(e.amount)}${e.company ? " · " + e.company : ""}`, "#/gider/" + e.id);
  // Şoför / operatör: bugün kaydı ya da puantaj işareti olmayanlar (pazar hariç)
  if (dow !== 0) {
    const ev = live(d, "personnel_events").filter((e) => e.date === date && OFF_EVENTS.includes(e.event_type));
    for (const p of live(d, "personnel").filter((p) => p.active !== false && (p.vehicle_id || live(d, "vehicles").some((v) => v.assignee_id === p.id)))) {
      const vids = new Set([p.vehicle_id, ...live(d, "vehicles").filter((v) => v.assignee_id === p.id).map((v) => v.id)].filter(Boolean));
      const has = today.some((w) => w.personnel_id === p.id || (!w.personnel_id && vids.has(w.vehicle_id))) || ev.some((e) => e.personnel_id === p.id);
      if (!has) push("warn", "Bugün", `${p.name}: bugün kayıt yok`, "Çalıştıysa şoför mesajını işleyin; çalışmadıysa puantajda izin/rapor işaretleyin", "#/puantaj/" + p.id + "?ay=" + date.slice(0, 7));
    }
  }
  for (const c of live(d, "cash_records").filter((c) => c.cash_status === "PERSONELDE" && (!realDate(c.date) || c.date<=date)))
    push("warn", c.date===date?"Bugün":"Biriken", `Personelde para: ${tl(c.amount)}`, `${nm("personnel", c.personnel_id) || "Personel"} henüz teslim etmedi`, "#/kasa/" + c.id);

  // ---- Biriken (son 60 gün) ----
  const from = addDays(date, -60);
  const recent = works.filter((w) => w.date >= from && w.date <= date);
  const unpriced = recent.filter((w) => w.date < date && !internal.has(w.customer_id) && missingCustomerWorkPrice(w,billed.has(w.id)));
  if (unpriced.length) {
    const byC = new Map();
    for (const w of unpriced) byC.set(w.customer_id, (byC.get(w.customer_id) || 0) + 1);
    const top = [...byC.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c, n]) => `${nm("customers", c) || "müşterisiz"} ${n}`).join(", ");
    push("warn", "Biriken", `${unpriced.length} işin fiyatı yok (son 60 gün)`, `${top} — fiyatsız iş hakedişe ve kâra girmez`, "#/isler?f=fiyatsiz");
  }
  // Hakediş kullanılan müşterilerde: 30 günden eski, fiyatlı, hakedişe girmemiş işler
  const hk = live(d, "hakedis").filter((h) => h.status !== "İptal");
  const inHk = new Set(hk.flatMap((h) => (h.items || []).map((it) => it.work_record_id)));
  const hkCust = new Set(hk.map((h) => h.customer_id));
  const old = works.filter((w) => hkCust.has(w.customer_id) && w.date < addDays(date, -30) && w.date >= addDays(date, -180) && workAmount(w) > 0 && !inHk.has(w.id));
  if (old.length) {
    const byC = new Map();
    for (const w of old) { const o = byC.get(w.customer_id) || { n: 0, a: 0 }; o.n++; o.a += workAmount(w); byC.set(w.customer_id, o); }
    for (const [c, o] of byC) push("warn", "Biriken", `${nm("customers", c)}: ${o.n} iş hakedişe girmemiş`, `${tl(o.a)} · 30 günden eski`, "#/hakedis/new");
  }
  // Müşteriye ait depo ve araç teslimatlarını tek litre ekstresinde değerlendir.
  for(const {customer:c,balance} of controls.fuel) {
    if(balance==null) {
      push("warn","Biriken","Mazot hesabı doğrulanamadı",c?.name||"Müşteri bağlantısını kontrol edin","#/mazot-hesaplari");
      continue;
    }
    const ws=works.filter(w=>w.customer_id===c.id && w.date<=date && Number(w.customer_fuel_allowance_l)>0);
    const last=[...live(d,'fuel_records').filter(f=>f.fuel_source==='Müşteri Verdi'),
      ...live(d,'fuel_tank_movements').filter(m=>m.move_type==='GİRİŞ')]
      .filter(f=>f.customer_id===c.id&&f.date<=date).map(f=>f.date).sort().at(-1)||'';
    const trips=ws.filter(w=>w.date>last&&w.unit==='Sefer').reduce((n,w)=>n+Number(w.quantity),0);
    const vehicle=new Set(ws.map(w=>w.vehicle_id)).size===1&&nm('vehicles',ws[0].vehicle_id);
    if(balance>0&&trips>=3)push("warn","Biriken",`${vehicle?vehicle+': ':''}${c.name}'dan ${fuelLitersText(balance)} mazot alınmadı`,
      `Müşteri bakiyesi · Son alımdan bu yana ${num(trips)} sefer`, "#/mazot-hesaplari");
  }
  // Faturası kesilmemiş işler (7 günden eski)
  const inv = invoiceQueue(d, { today: date }).filter((q) => q.oldestDays > 7);
  for (const q of inv.slice(0, 5)) push("warn", "Biriken", `${q.customer.name}: ${q.n} işin faturası kesilmedi`, `${Math.round(q.net).toLocaleString("tr-TR")} ₺ (KDV hariç) · en eski ${q.oldestDays} gün`, "#/fatura/" + q.customer.id);
  const open = live(d, "maintenance_records").filter((m) => m.status && /arıza|bekl|açık|serviste|devam/i.test(m.status) && !/tamam|kapandı|bitti/i.test(m.status));
  if (open.length) push("info", "Biriken", `${open.length} açık arıza / bakım`, open.slice(0, 3).map((m) => `${nm("vehicles", m.vehicle_id)} ${m.maint_type || ""}`).join(", "), "#/bakim");

  // Veri sağlığı: kopuk bağ, mükerrer, eksi stok… (dosyalar ekranda ayrıca denetlenir)
  const integ = integrityCheck(d, { today: date });
  if (integ.errors) push("warn", "Biriken", `Veri sağlığı: ${integ.errors} tutarsızlık`, integ.issues.filter((x) => x.sev === "error").slice(0, 2).map((x) => x.text).join(" · "), "#/veri-sagligi");
  const rank = { alert: 0, warn: 1, info: 2 };
  items.sort((a, b) => (a.group === b.group ? 0 : a.group === "Bugün" ? -1 : 1) || rank[a.kind] - rank[b.kind]);
  return { controls, items, warns: items.filter((i) => i.kind !== "info").length };
}
