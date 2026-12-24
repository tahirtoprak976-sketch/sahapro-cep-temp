import {isPhysicalWork,isBillingOnly} from './work-role.js';
import {customerFuelStatement,fuelLitersText,fuelRulesOf} from './assistant-rules.js';
import {financeResultText} from './finance-quality-ui.js';
import {dailyWorks,pdfAttention,vehicleSummary,workAttention} from './attention.js';
import {homeScope,homePriorities} from './home-overview.js';
import {pendingCustomerCash,executiveHome,executiveHomeHTML} from './executive-home.js';
import {pendingFuelSummary} from './historical-fuel.js';
import {mountFleetHome} from './fleet-document-ui.js';
// SAHAPRO SOLO — Dashboard · Gün Sonu · Yönetici · Raporlar · Daha Fazla
import { todayBoard } from "./today.js";
import { monthlySeries, vehicleSeries, financePeriodSummary } from "./finance-chart.js";
import {
  qs,
  qsa,
  esc,
  appbar,
  stat,
  li,
  emptyState,
  notice,
  kv,
  badge,
  statusBadge,
  segBar,
  searchBar,
  sheet,
  toast,
  downloadBlob,
  shareText,
  printHTML,
  fmtTL,
  fmtNum,
  trDate,
  todayStr,
  confirmDialog,
} from "./ui.js";
import {
  APP_VERSION,
  daySummary,
  smartAlerts,
  buildWhatsAppText,
  calcTankBalance,
  profitability,
  isActive,
  matchSearch,
  addDays,
  toCSV,
  WORK_TYPES,
} from "./core.js";

export async function screen(ctx) {
  const sub = ctx.parts[0] || "";
  if (ctx.parts.length === 0) return dashboard(ctx);
  if (sub === "gunsonu" || ctx.parts[0] === "gunsonu") return dayClose(ctx);
  if (sub === "raporlar") return reports(ctx);
  if (sub === "yonetici") return manager(ctx);
  if (sub === "daha") return more(ctx);
  return dashboard(ctx);
}

async function loadAll(db) {
  const stores = [
    "work_records",
    "fuel_records",
    "pending_fuel_records",
    "fuel_tank_movements",
    "expense_records",
    "maintenance_records",
    "cash_records",
    "personnel_events",
    "slips",
    "hakedis",
    "cari_movements",
    "documents",
    "vehicles",
    "customers",
    "sites",
    "personnel",
    "price_book",
    "suppliers",
    "contractors",
    "payables",
    "payroll_entries",
    "supplier_payments",
    "instruments",
    "dump_sites",
    "dump_entries",
    "inbox_messages",
    "quarries",
    "aliases",
  ];
  const data = {};
  for (const s of stores) data[s] = (await db.getAll(s)) || [];
  return data;
}

function dumpReviewNotice(months) {
  return (months.some(m=>m.fuelPending) ? '<div data-fuel-reconciliation-review>'+notice('warn','Geçmiş yakıt mutabakat bekliyor. Bekleyen litreler stoktan düşülmedi ve maliyet sayılmadı; maliyet toplamı eksik, kâr hesaplanmadı. Depo ekranından inceleyin.')+'</div>' : '') + (months.some(m=>m.dumpUnknown||m.dumpUnverified)
    ? '<div data-dump-review>'+notice("warn","Bazı döküm tahminlerinin dayanağı doğrulanamadı. Bilinmeyen kısım sıfır maliyet değildir; maliyet eksik, tahmini kâr fazla görünebilir. Masraflar ekranında fiş ve tahmin kapsamını kontrol edin.")+'</div>'
    : "");
}

// ================= DASHBOARD =================
function dashboardTrends(data,today) {
  const days=dailyWorks(data,today),peak=Math.max(1,...days.map(day=>day.count));
  const fleet=vehicleSummary(data,today.slice(0,8)+'01',today).slice(0,8);
  const fuel=data.customers.filter(customer=>isActive(customer)&&(fuelRulesOf(customer).length||
    data.work_records.some(work=>isActive(work)&&work.customer_id===customer.id&&Number(work.customer_fuel_allowance_l)>0)))
    .map(customer=>({customer,statement:customerFuelStatement(data,customer.id,{today})}));
  return `
    <div data-daychart style="display:grid;grid-template-columns:repeat(14,minmax(0,1fr));gap:3px;align-items:end;height:96px">
      ${days.map(day=>{
        const units=Object.entries(day.units).map(([unit,quantity])=>fmtNum(quantity)+' '+unit.toLocaleLowerCase('tr-TR')).join(', ');
        const label=trDate(day.date)+': '+day.count+' iş'+(units?' ('+units+')':'');
        return `<button type="button" data-go="#/isler?from=${day.date}&to=${day.date}" aria-label="${esc(label)}" title="${esc(label)}" style="border:0;padding:0;background:transparent"><span class="tiny">${day.count||''}</span><span style="display:block;height:${Math.max(2,day.count/peak*64)}px;background:var(--brand-orange,#f5a623)"></span></button>`;
      }).join('')}
    </div>
    ${fleet.length?`<h3>Araçlar — bu ay</h3><table class="tiny" style="width:100%"><thead><tr><th>Araç</th><th>Saat</th><th>Sefer</th><th>Yevmiye</th><th>Ton</th></tr></thead><tbody>${fleet.map(row=>`<tr><td>${esc(row.name)}</td>${['Saat','Sefer','Yevmiye','Ton'].map(unit=>`<td>${fmtNum(row[unit])}</td>`).join('')}</tr>`).join('')}</tbody></table>`:''}
    ${fuel.length?`<h3>Mazot anlaşmaları</h3>${fuel.map(({customer,statement})=>{
      const balance=statement.current_balance_l;
      return `<p><a href="#/musteriler/${esc(encodeURIComponent(customer.id))}">${esc(customer.name)}</a> · Hak edilen ${fuelLitersText(statement.current_earned_l)} · Alınan ${fuelLitersText(statement.current_received_l)} · ${balance<0?'Fazla '+fuelLitersText(-balance):'Kalan '+fuelLitersText(balance)}</p>`;
    }).join('')}`:''}`;
}

async function dashboard(ctx) {
  const {root,db,names}=ctx,today=todayStr(),data=await loadAll(db),scope=homeScope(ctx.query||{},today);
  // Existing operation/closing links are explicit requests, separate from the compact default home.
  if(['op_date','op_vehicle','op_personnel','op_tab'].some(key=>Object.hasOwn(ctx.query||{},key))){
    root.innerHTML=appbar('Operasyon ve kapanış',trDate(ctx.query.op_date||today))+'<div data-operation-desk-mount></div>';
    const holder=qs('[data-operation-desk-mount]',root);
    try{
      const operationData={...data};
      for(const store of ['shift_assignments','daily_closings','attachments','downtime_records','meta'])operationData[store]=(await db.getAll(store))||[];
      const {mountOperationDesk}=await import('./operation-ui.js');await mountOperationDesk(ctx,holder,operationData);
    }catch(error){holder.innerHTML=notice('warn','Operasyon kayıtları okunamadı; boş veya sıfır kabul edilmedi. '+esc(error.message||error))+'<button class="btn" data-op-reload>Yeniden dene</button>';qs('[data-op-reload]',holder).onclick=()=>ctx.reload();}
    return;
  }
  const works=data.work_records.filter(isPhysicalWork).filter(w=>isActive(w)&&w.date>=scope.from&&w.date<=scope.to).sort((a,b)=>b.date.localeCompare(a.date)||String(b.created_at||'').localeCompare(String(a.created_at||'')));
  const fuel=data.fuel_records.filter(f=>isActive(f)&&f.date>=scope.from&&f.date<=scope.to).reduce((s,f)=>s+(Number(f.liters)||0),0);
  const units={};for(const w of works)units[w.unit]=(units[w.unit]||0)+(Number(w.quantity)||0);
  const board=todayBoard(data,{today,lastBackupAt:await db.metaGet('last_backup_at'),yardSettings:await db.metaGet('yard_settings')||{},collectNotes:await db.metaGet('collect_notes')||{}});
  const decisions=executiveHome(data,{today,notes:await db.metaGet('collect_notes')||{},cash:await db.metaGet('cash_on_hand')});
  const reviews=[...pdfAttention(data,await db.getAll('meta')),...workAttention(data)]
    .map(({key,title,why,next,hash})=>({key,title,why,next,href:hash}));
  const reviewRoutes=new Set(reviews.map(item=>item.href));
  const priorities=[...reviews,...homePriorities(decisions,board).filter(item=>
    !reviewRoutes.has(item.href?.replace(/&.*$/, '')))];
  const periodResult=financePeriodSummary(data,{from:scope.from,to:scope.to,today});
  const item=t=>`<a class="home-priority" ${t.key?`data-attn="${esc(t.key)}"`:''} href="${esc(t.href||'#/saha-akisi')}"><b>${esc(t.title)}</b>${t.why?`<small>${t.next?'Neden: ':''}${esc(t.why)}</small>`:''}${t.next?`<small>Sonraki adım: ${esc(t.next)}</small>`:''}<span>İncele ›</span></a>`;
  root.innerHTML=appbar('Günlük özet',trDate(today),{right:'<a class="btn" href="#/ara" aria-label="Kayıtlarda ara">Ara</a>'})+`
    <section class="card home-day" data-home-day>
    <a class="field-link" href="#/saha-gelen"><b>Saha Gelen Kutusu</b><span data-field-count>İncele ›</span></a>
    <div class="home-periods" aria-label="Özet dönemi">${[['today','Bugün'],['week','Son 7 gün'],['month','Bu ay']].map(([key,label])=>`<a class="btn ${scope.period===key?'primary':''}" href="#/?period=${key}" ${scope.period===key?'aria-current="page"':''}>${label}</a>`).join('')}</div><p class="small muted">${trDate(scope.from)} – ${trDate(scope.to)}</p><div class="statgrid">${stat(fmtNum(works.length),'İş kaydı')}${stat(fmtNum(fuel),'Yakıt L')}</div><p class="small">${Object.entries(units).map(([unit,n])=>`${fmtNum(n)} ${esc(unit)}`).join(' · ')||'Bu dönemde iş kaydı yok.'}</p><div data-assist-hero>
      <label class="field">Ne yapmak istiyorsunuz?<textarea data-hero-msg rows="2" style="width:100%;font-size:16px"></textarea></label>
      <a class="btn primary block" href="#/akilli-asistan" data-hero-go>Asistanı aç</a>
      <div class="home-actions"><a class="btn primary" href="#/isler/new">İş ekle</a><a class="btn" href="#/akilli-asistan?yapistir=1">Mesaj yapıştır</a><a class="btn" href="#/akilli-asistan?foto=1">Fiş / fotoğraf</a><a class="btn" href="#/akilli-asistan?mic=1">Sesle anlat</a><a class="btn" href="#/finans/kasa/new">Tahsilat gir</a><a class="btn" href="#/akilli-asistan/soru">Rapor sor</a></div>
    </div></section>
    ${periodResult.resultIncomplete?`<section class="card" role="status" data-home-profit>${esc(financeResultText(periodResult))}<p class="small">Seçili dönemin eksik kaynaklarını doğrulamadan sayısal sonuç gösterilmez.</p>${dumpReviewNotice([periodResult])}<a href="#/veri-sagligi">Kaynakları incele</a></section>`:''}
    <section class="card" data-home-priorities><div class="row between"><h2>Öncelikli kontroller</h2><a class="btn sm" href="#/saha-akisi">Günlük kontrol</a></div>${priorities.slice(0,3).map(item).join('')||'<p>Bu kontrollerde öncelikli kayıt yok.</p>'}${priorities.length>3?`<details><summary>Diğer ${priorities.length-3} kontrolü gör</summary>${priorities.slice(3).map(item).join('')}</details>`:''}<div data-brief></div></section>
    ${executiveHomeHTML(decisions,{compact:true})}
    <details class="card" ${periodResult.dump||periodResult.dumpUnknown||periodResult.dumpUnverified?'open':''}><summary>Seçili dönemin maliyet ayrıntıları</summary><div data-monthly-costs>${kv('Kayıtlı maliyet · tahmin dahil',fmtTL(periodResult.cost)+' ₺')}${periodResult.dump||periodResult.dumpUnknown||periodResult.dumpUnverified?`<div data-home-dump>${kv('Döküm — kesinleşen',fmtTL(periodResult.dumpConfirmed)+' ₺')}${kv('Döküm — kalan tahmin',periodResult.dumpUnknown?'Hesaplanamadı — kalan tahmin eksik':fmtTL(periodResult.dumpEstimated)+' ₺')}</div>`:''}<p class="small muted">Bilinmeyen maliyetler sıfır değildir. Kesinleşen ve tahmini tutarlar ayrıdır; bu toplam kasadan çıkan para değildir.</p><a class="btn" href="#/gider?from=${scope.from}&to=${scope.to}">Dönemin maliyet kaynaklarını aç</a></div></details>
    <section class="card" data-home-last><div class="row between"><h2>Son işler · ${scope.label}</h2><a class="btn sm" href="#/isler?from=${scope.from}&to=${scope.to}">Tümü</a></div>${works.slice(0,3).map(w=>li({ic:'⚒',href:'#/isler/'+w.id,t1:esc(names.customers[w.customer_id]||'Müşteri'),t2:esc(names.vehicles[w.vehicle_id]||'Araç')+' · '+trDate(w.date),end:fmtNum(w.quantity)+' '+esc(w.unit||'')})).join('')||'<p class="muted">Henüz kayıt yok.</p>'}</section>
    <details class="card" data-home-trends><summary>Son 14 gün ve araç özeti</summary><div data-home-trends-content></div></details>
    <div data-fleet-home-mount></div><div class="home-actions"><a class="btn" href="#/saha-akisi">Operasyon ve kapanış</a><a class="btn" href="#/isletme-panosu">Grafikler ve dönem analizi</a><a class="btn" href="#/filo">Filo ve belgeler</a></div>`;
  if(localStorage.getItem('solo-saha-172-session'))void import('./field-ui.js').then(m=>m.homeHint(qs('[data-field-count]',root))).catch(()=>{});
  const trends=qs('[data-home-trends]',root),trendContent=qs('[data-home-trends-content]',trends);
  trends.ontoggle=()=>{if(trends.open&&!trendContent.firstElementChild)trendContent.innerHTML=dashboardTrends(data,today);};
  const heroLink=qs('[data-hero-go]',root), heroInput=qs('[data-hero-msg]',root);
  heroInput.oninput=()=>{heroLink.textContent=heroInput.value.trim()?'Asistana gönder':'Asistanı aç';};
  heroLink.onclick=(event)=>{
    const text=heroInput.value.trim();
    if(!text)return;
    event.preventDefault();
    try{sessionStorage.setItem('sp_hero_msg',text);}
    catch(error){toast('Mesaj asistana taşınamadı. '+error.message,'err');return;}
    location.hash='#/akilli-asistan?hazir=1';
  };
  const brief=qs('[data-brief]',root);
  await (await import('./brief.js')).briefCard({...ctx,toast},brief,data,{compact:true});
  await mountFleetHome(ctx);
}

// Uyarının ilgili kaydı / bölümü
export function alertHref(a) {
  if (a?.href) return a.href;
  const r = a?.ref || {};
  const id = r.id ? "/" + encodeURIComponent(r.id) : "";
  const map = { work: "#/isler", expense: "#/gider", fuel: "#/yakit", maintenance: "#/bakim", cash: "#/kasa", vehicle: "#/filo", document: "#/belgeler", customer: "#/musteriler", supplier: "#/esnaf" };
  if (r.type === "settings") return "#/ayarlar?tab=yedek";
  if (r.type === "tank") return "#/depo";
  return map[r.type] ? map[r.type] + id : null;
}
function showAlerts(ctx, alerts, title = "Akıllı Uyarılar") {
  const sh = sheet(
    `<h3>${esc(title)} (${alerts.length})</h3><div class="muted tiny" style="margin-bottom:6px">Uyarıya dokunun → ilgili kayda gider.</div>` +
      alerts
        .map((a, i) => {
          const href = alertHref(a);
          return `<div class="notice ${a.kind === "alert" ? "danger" : a.kind === "warn" ? "warn" : "info"} ${href ? "tap" : ""}" style="margin-bottom:7px;${href ? "cursor:pointer" : ""}" ${href ? `data-alert-go="${esc(href)}" role="button" tabindex="0"` : ""}><span>${a.kind === "alert" ? "⛔" : a.kind === "warn" ? "⚠" : "ℹ"}</span><span style="flex:1">${esc(a.text)}</span>${href ? '<span class="muted">›</span>' : ""}</div>`;
        })
        .join(""),
  );
  const open = async (href) => {
    const { sheetClose } = await import("./ui.js");
    sheetClose(true);
    location.hash = href;
  };
  for (const el of document.querySelectorAll("[data-alert-go]")) {
    el.addEventListener("click", () => open(el.dataset.alertGo));
    el.addEventListener("keydown", (e) => { if (e.key === "Enter") open(el.dataset.alertGo); });
  }
  return sh;
}

// ================= GÜN SONU =================
async function dayClose(ctx) {
  const { root, db, names } = ctx;
  const today = todayStr();
  const data = await loadAll(db);
  const sum = daySummary(today, data);
  const alerts = smartAlerts(data, {
    today,
    lastBackupAt: await db.metaGet("last_backup_at"),
  });
  // Eksik avcısı: bugün eksik kalanlar + biriken açıklar (her madde ilgili kayda gider)
  const attCount = {};
  for (const a of await db.getAll("attachments")) attCount[a.record_type + ":" + a.record_id] = (attCount[a.record_type + ":" + a.record_id] || 0) + 1;
  const { dayCloseChecks } = await import("./day-close-core.js");
  const chk = dayCloseChecks(data, { date: today, attCount });
  const closed = await db.metaGet("day_closed");
  const KIND = { alert: "#d9534f", warn: "#e0a030", info: "#9aa4b2" };
  const itemHtml = (i) => `<div class="card${i.href ? " tap" : ""}" ${i.href ? `data-go="${esc(i.href)}"` : ""} style="border-left:4px solid ${KIND[i.kind]};padding:10px 12px"><div class="row between"><b class="small">${esc(i.text)}</b>${i.href ? '<span class="muted">›</span>' : ""}</div>${i.sub ? `<div class="tiny muted" style="margin-top:2px">${esc(i.sub)}</div>` : ""}</div>`;
  const groups = ["Bugün", "Biriken"].map((g) => [g, chk.items.filter((i) => i.group === g)]).filter(([, xs]) => xs.length);

  root.innerHTML =
    appbar("Günü Kapat", trDate(today)) +
    `
    <div class="statgrid" style="margin-top:8px">
      ${stat(fmtNum(sum.work_count), "İş")}${stat(fmtNum(sum.total_sefer), "Sefer")}${stat(fmtNum(sum.total_saat), "Saat")}${stat(fmtNum(sum.total_yevmiye), "Yevmiye")}
      ${stat(fmtNum(sum.fuel_liters), "Yakıt L")}${stat(fmtTL(sum.expense_total), "Gider ₺")}${stat(fmtTL(sum.tahsilat_total), "Tahsilat ₺")}${stat(fmtNum(sum.personnel_active), "Personel")}
    </div>
    ${sum.slip_count ? `<div class="row" style="margin-bottom:8px">${badge(sum.slip_count + " dijital fiş", "ok")}</div>` : ""}
    ${closed?.date === today ? notice("ok", `Gün kapatıldı (${new Date(closed.at).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}${closed.open ? ` · ${closed.open} madde açık bırakıldı` : ""})`) : ""}
    ${groups.length ? groups.map(([g, xs]) => `<div class="section-title">${g === "Bugün" ? "Bugün eksik kalanlar" : "Biriken açıklar"} (${xs.length})</div>` + xs.map(itemHtml).join("")).join("") : notice("ok", "Eksik bulunamadı — gün temiz.")}
    <button class="btn primary block" data-close style="margin:10px 0">🌙 ${chk.warns ? `Günü kapat (${chk.warns} madde açık kalacak)` : "Günü kapat"}</button>
    <div style="height:60px"></div>
    <div class="actionbar">
      <button class="btn" data-wa>📱 WhatsApp</button>
      <button class="btn" data-pdf>🖨 PDF</button>
      <button class="btn primary" data-backup>💾 Yedekle</button>
    </div>`;

  qs("[data-close]", root).addEventListener("click", async () => {
    await db.metaSet("day_closed", { date: today, at: new Date().toISOString(), open: chk.warns });
    toast("Gün kapatıldı", "ok"); ctx.reload();
  });
  qs("[data-wa]", root).addEventListener("click", async () => {
    const txt = buildWhatsAppText(today, data, names);
    await shareText(txt);
  });
  qs("[data-pdf]", root).addEventListener("click", async () => {
    const pdf = await import("./pdf.js");
    await pdf.dailyReportPdf(today, data, names);
  });
  qs("[data-backup]", root).addEventListener("click", async () => {
    const crm = await import("./m-crm.js");
    await crm.doBackup(ctx);
  });
}

// ================= YÖNETİCİ =================
async function manager(ctx) {
  const { root, db, names } = ctx;
  const today = todayStr();
  const data = await loadAll(db);
  const sum = daySummary(today, data);
  const pendingCash = data.cash_records
    .filter((c) => isActive(c) && c.cash_status === "PERSONELDE")
    .reduce((s, c) => s + (Number(c.amount) || 0), 0);
  const { customerBalances } = await import("./collect-core.js");
  const cariByCust = customerBalances(data).bal;
  const alacaklar = Object.entries(cariByCust)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
  const machinesToday = [
    ...new Set(
      data.work_records.filter(isPhysicalWork)
        .filter((w) => isActive(w) && w.date === today)
        .map((w) => w.vehicle_id),
    ),
  ];

  // Kârlılık (bu ay)
  const from = today.slice(0, 8) + "01";
  const curM = monthlySeries(data, { today, months: 1, fuelRefPrice: await db.metaGet("fuel_ref_price") })[0];

  root.innerHTML =
    appbar("Yönetici Paneli", trDate(today)) +
    `
    <div class="section-title">Bugün ne yaptık?</div>
    <div class="card">
      ${kv("İş kaydı", fmtNum(sum.work_count) + " adet")}
      ${kv(
        "Çalışan makine/araç",
        fmtNum(machinesToday.length) +
          " — " +
          (machinesToday
            .map((id) => names.vehicles[id])
            .filter(Boolean)
            .slice(0, 4)
            .join(", ") || "—"),
      )}
      ${kv("Sefer / Saat / Yevmiye", `${fmtNum(sum.total_sefer)} / ${fmtNum(sum.total_saat)} / ${fmtNum(sum.total_yevmiye)}`)}
      ${kv("Yakıt", fmtNum(sum.fuel_liters) + " Lt")}
      ${kv("Gider", fmtTL(sum.expense_total) + " ₺")}
      ${kv("Tahsilat", fmtTL(sum.tahsilat_total) + " ₺")}
      ${kv("Personelde para", fmtTL(pendingCash) + " ₺")}
      ${kv("Açık arıza", fmtNum(sum.open_breakdowns) + " adet")}
    </div>
    <div class="section-title">Müşteriden Alacak (cari)</div>
    ${alacaklar.length ? alacaklar.map(([cid, v]) => li({ ic: "🏢", href: "#/cari/" + cid, t1: esc(names.customers[cid] || "—"), end: `<span class="amt">${fmtTL(v)} ₺</span>` })).join("") : emptyState("🏢", "Açık alacak yok")}
    <div class="section-title">Tahmini Operasyon Sonucu — Bu Ay</div>
    <div class="card">
      <div class="tiny muted" style="margin-bottom:6px">Muhasebe net kârı değildir; saha verilerinden tahmindir.</div>
      ${kv("İş değeri (parayla ödenen fiyatlı işler)", fmtTL(curM.work) + " ₺")}
      ${curM.fuelPayL || curM.fuelGotL ? kv("Mazot karşılığı işler (TL sayılmaz)", fmtNum(curM.fuelPayL) + " L hak edildi · " + fmtNum(curM.fuelGotL) + " L alındı") : ""}
      ${kv("Yakıt", fmtTL(curM.fuel) + " ₺")}
      ${kv("Gider", fmtTL(curM.expense) + " ₺")}
      ${kv("Bakım/Arıza", fmtTL(curM.maint) + " ₺")}
      ${kv("Esnaf alışı", fmtTL(curM.esnaf) + " ₺")}
      ${curM.dump ? kv("Döküm ücreti", fmtTL(curM.dump) + " ₺") : ""}
      ${curM.pay ? kv("Personel maaşı (kapatılan aylar)", fmtTL(curM.pay) + " ₺") : ""}
      <div class="divider"></div>
      <div data-manager-profit>${kv("KDV hariç faaliyet farkı",financeResultText(curM))}</div>
      ${curM.financialReview ? notice("warn", `${curM.financialReview} işte hakediş kaynağı doğrulanamadı; kayıtlı tutarlar korunarak gösterildi. Veri Sağlığı ve kaynak işi kontrol edin.`) : ""}
      ${dumpReviewNotice([curM])}
      ${curM.unpriced ? `<div class="muted tiny">⚠ ${curM.unpriced} işin fiyatı yok; sonuç eksik olabilir.</div>` : ""}
    </div>`;
}

// ================= RAPORLAR =================
const REPORTS = [
  { v: "gunluk", t: "Günlük İş" },
  { v: "musteri", t: "Müşteri" },
  { v: "santiye", t: "Şantiye" },
  { v: "arac", t: "Araç/Makine" },
  { v: "personel", t: "Personel" },
  { v: "yakit", t: "Yakıt" },
  { v: "gider", t: "Gider" },
  { v: "bakim", t: "Bakım" },
  { v: "kasa", t: "Kasa" },
  { v: "cari", t: "Cari" },
  { v: "hakedis", t: "Hakediş" },
  { v: "taseron", t: "Taşeron" },
];
async function reports(ctx) {
  const { root, db, names, query } = ctx;
  const type = query.type || "gunluk";
  const data = await loadAll(db);
  const today = todayStr();
  const f = {
    from: query.from || (type === "gunluk" ? today : today.slice(0, 8) + "01"),
    to: query.to || today,
    customer_id: query.customer_id || "",
    site_id: query.site_id || "",
    vehicle_id: query.vehicle_id || "",
    personnel_id: query.personnel_id || "",
  };
  const inR = (d) => d >= f.from && d <= f.to;
  const match = (r) =>
    inR(r.date || "") &&
    (!f.customer_id || r.customer_id === f.customer_id) &&
    (!f.site_id || r.site_id === f.site_id) &&
    (!f.vehicle_id || r.vehicle_id === f.vehicle_id) &&
    (!f.personnel_id || r.personnel_id === f.personnel_id);

  const nm = (s, id) => names[s][id] || "—";
  let rows = [],
    total = null,
    reportWarning = "",
    headers = [],
    title = REPORTS.find((r) => r.v === type).t;

  if (
    type === "gunluk" ||
    type === "musteri" ||
    type === "santiye" ||
    type === "arac"
  ) {
    const ws = data.work_records.filter(isPhysicalWork)
      .filter(isActive)
      .filter(match)
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    headers = ["Tarih", "Müşteri", "Şantiye", "Araç", "İş", "Miktar", "Birim"];
    rows = ws.map((w) => [
      trDate(w.date),
      nm("customers", w.customer_id),
      nm("sites", w.site_id),
      nm("vehicles", w.vehicle_id),
      w.work_type || "İş",
      fmtNum(w.quantity),
      w.unit || "",
    ]);
    const sefer = ws
      .filter((w) => w.unit === "Sefer")
      .reduce((s, w) => s + (Number(w.quantity) || 0), 0);
    const saat = ws
      .filter((w) => w.unit === "Saat")
      .reduce((s, w) => s + (Number(w.quantity) || 0), 0);
    const yev = ws
      .filter((w) => w.unit === "Yevmiye")
      .reduce((s, w) => s + (Number(w.quantity) || 0), 0);
    total = `${ws.length} iş · ${fmtNum(sefer)} sefer · ${fmtNum(saat)} saat · ${fmtNum(yev)} yevmiye`;
  } else if (type === "yakit") {
    const xs = data.fuel_records.filter(isActive).filter(match);
    headers = ["Tarih", "Araç", "Personel", "Litre", "Tutar", "Kaynak"];
    rows = xs.map((x) => [
      trDate(x.date),
      nm("vehicles", x.vehicle_id),
      nm("personnel", x.personnel_id),
      fmtNum(x.liters),
      x.total ? fmtTL(x.total) + " ₺" : "—",
      x.fuel_source || "",
    ]);
    const pending=pendingFuelSummary({pending_fuel_records:(data.pending_fuel_records||[]).filter(match)});
    reportWarning=pending.warning;
    total = `${xs.reduce((s, x) => s + (Number(x.liters) || 0), 0)} Lt · ${fmtTL(xs.reduce((s, x) => s + (Number(x.total) || 0), 0))} ₺${pending.count?' · '+pending.warning:''}`;
  } else if (type === "gider") {
    const xs = data.expense_records.filter(isActive).filter(match);
    headers = ["Tarih", "Kategori", "Personel", "Tutar", "Ödeme", "Açıklama"];
    rows = xs.map((x) => [
      trDate(x.date),
      x.category || "",
      nm("personnel", x.personnel_id),
      fmtTL(x.amount) + " ₺",
      x.payment_method || "",
      x.description || "",
    ]);
    total = fmtTL(xs.reduce((s, x) => s + (Number(x.amount) || 0), 0)) + " ₺";
  } else if (type === "bakim") {
    const xs = data.maintenance_records.filter(isActive).filter(match);
    headers = ["Tarih", "Araç", "Tür", "Durum", "Maliyet", "Açıklama"];
    rows = xs.map((x) => [
      trDate(x.date),
      nm("vehicles", x.vehicle_id),
      x.maint_type || "",
      x.status || "",
      x.cost ? fmtTL(x.cost) + " ₺" : "—",
      x.description || "",
    ]);
    total = fmtTL(xs.reduce((s, x) => s + (Number(x.cost) || 0), 0)) + " ₺";
  } else if (type === "kasa") {
    const xs = data.cash_records.filter(isActive).filter(match);
    headers = ["Tarih", "Tür", "Tutar", "Personel", "Müşteri", "Durum"];
    rows = xs.map((x) => [
      trDate(x.date),
      x.cash_type || "",
      fmtTL(x.amount) + " ₺",
      nm("personnel", x.personnel_id),
      nm("customers", x.customer_id),
      x.cash_status || "",
    ]);
  } else if (type === "cari") {
    const xs = data.cari_movements
      .filter(isActive)
      .filter(
        (m) =>
          inR(m.date || "") &&
          (!f.customer_id || m.customer_id === f.customer_id),
      );
    headers = ["Tarih", "Müşteri", "Tür", "Tutar", "Açıklama"];
    rows = xs.map((x) => [
      trDate(x.date),
      nm("customers", x.customer_id),
      x.type,
      (x.amount > 0 ? "+" : "") + fmtTL(x.amount) + " ₺",
      x.reason || x.note || "",
    ]);
    total =
      "Bakiye: " +
      fmtTL(xs.reduce((s, x) => s + (Number(x.amount) || 0), 0)) +
      " ₺";
  } else if (type === "hakedis") {
    const xs = data.hakedis
      .filter(isActive)
      .filter((h) => !f.customer_id || h.customer_id === f.customer_id);
    headers = ["No", "Müşteri", "Dönem", "Durum", "Toplam"];
    rows = xs.map((x) => [
      "#" + String(x.hakedis_no || 0).padStart(6, "0"),
      nm("customers", x.customer_id),
      `${trDate(x.date_from)}–${trDate(x.date_to)}`,
      x.status,
      fmtTL(x.grand_total) + " ₺",
    ]);
    total =
      fmtTL(
        xs
          .filter((x) => x.status === "Kesinleşti")
          .reduce((s, x) => s + (Number(x.grand_total) || 0), 0),
      ) + " ₺ (kesinleşen)";
  } else if (type === "personel") {
    const ws = data.work_records.filter(isPhysicalWork).filter(isActive).filter(match);
    const ev = data.personnel_events.filter(isActive).filter(match);
    const byP = {};
    for (const w of ws) {
      const k = w.personnel_id || "-";
      byP[k] = byP[k] || { is: 0, saat: 0, sefer: 0, yev: 0 };
      byP[k].is++;
      byP[k][
        w.unit === "Saat" ? "saat" : w.unit === "Sefer" ? "sefer" : "yev"
      ] += Number(w.quantity) || 0;
    }
    headers = ["Personel", "İş", "Sefer", "Saat", "Yevmiye", "Hareket"];
    rows = Object.entries(byP).map(([pid, v]) => [
      nm("personnel", pid),
      v.is,
      fmtNum(v.sefer),
      fmtNum(v.saat),
      fmtNum(v.yev),
      ev.filter((e) => e.personnel_id === pid).length,
    ]);
  } else if (type === "taseron") {
    const vehs = data.vehicles.filter(
      (v) => isActive(v) && v.ownership === "Taşeron",
    );
    const ids = new Set(vehs.map((v) => v.id));
    const ws = data.work_records.filter(isPhysicalWork)
      .filter(isActive)
      .filter((w) => ids.has(w.vehicle_id) && match(w));
    headers = ["Tarih", "Araç", "İş", "Miktar", "Birim"];
    rows = ws.map((w) => [
      trDate(w.date),
      nm("vehicles", w.vehicle_id),
      w.work_type || "",
      fmtNum(w.quantity),
      w.unit || "",
    ]);
  }

  const q = (query.q || "").toLocaleLowerCase("tr-TR");
  const frows = q
    ? rows.filter((r) => r.join(" ").toLocaleLowerCase("tr-TR").includes(q))
    : rows;
  const csvName = `sahapro_${type}_${f.from}_${f.to}.csv`;

  root.innerHTML =
    appbar("Rapor Merkezi", "Filtrele · PDF · CSV · Paylaş") +
    `
    <div style="height:10px"></div>
    <div class="card tap" data-go="#/detayli-rapor" style="border-left:4px solid var(--accent)"><div class="row between"><span><b>📑 Detaylı Raporlar</b><br><span class="small muted">Döküm sahası, ocak, müşteri, şantiye, araç, personel, esnaf, yakıt, gider, bakım… seçin; her kaydı ayrıntısıyla görün, kurumsal PDF alın</span></span><span class="muted">›</span></div></div>
    ${segBar(REPORTS, type, (v) => `#/raporlar?type=${v}`)}
    <div class="card">
      <div class="formgrid2">
        <div class="field"><label>Başlangıç</label><input type="date" data-f="from" value="${f.from}"></div>
        <div class="field"><label>Bitiş</label><input type="date" data-f="to" value="${f.to}"></div>
      </div>
      <div class="formgrid2">
        <div class="field"><label>Müşteri</label><select data-f="customer_id"><option value="">Tümü</option>${data.customers
          .filter(isActive)
          .map(
            (c) =>
              `<option value="${c.id}" ${c.id === f.customer_id ? "selected" : ""}>${esc(c.name)}</option>`,
          )
          .join("")}</select></div>
        <div class="field"><label>Araç</label><select data-f="vehicle_id"><option value="">Tümü</option>${data.vehicles
          .filter(isActive)
          .map(
            (c) =>
              `<option value="${c.id}" ${c.id === f.vehicle_id ? "selected" : ""}>${esc(c.name)}</option>`,
          )
          .join("")}</select></div>
      </div>
      ${searchBar("Rapor içinde ara…", query.q || "")}
    </div>
    ${total ? `<div class="row between" style="margin:4px 2px 8px"><span class="section-title" style="margin:0">${esc(title)} (${frows.length})</span><span class="badge accent">${esc(total)}</span></div>` : `<div class="section-title">${esc(title)} (${frows.length})</div>`}
    ${
      frows.length
        ? `<div class="card" style="overflow-x:auto;padding:8px"><table style="width:100%;border-collapse:collapse;font-size:12px">${"<tr>" + headers.map((h) => `<th style="text-align:left;padding:7px 6px;border-bottom:2px solid var(--border2);color:var(--muted);white-space:nowrap">${esc(h)}</th>`).join("") + "</tr>"}${frows
            .slice(0, 200)
            .map(
              (r) =>
                "<tr>" +
                r
                  .map(
                    (c) =>
                      `<td style="padding:6px;border-bottom:1px solid var(--border);white-space:nowrap">${esc(c)}</td>`,
                  )
                  .join("") +
                "</tr>",
            )
            .join("")}</table></div>`
        : emptyState("📊", "Bu filtreye uygun kayıt yok")
    }
    <div class="actionbar">
      <button class="btn" data-csv>CSV</button>
      <button class="btn" data-pdf>🖨 PDF</button>
      <button class="btn" data-share>Paylaş</button>
    </div>`;

  const applyFilters = () => {
    const nf = {};
    for (const e of qsa("[data-f]", root)) nf[e.dataset.f] = e.value;
    const qv = qs("[data-search]", root).value;
    ctx.go(
      `#/raporlar?type=${type}&from=${nf.from}&to=${nf.to}&customer_id=${nf.customer_id || ""}&vehicle_id=${nf.vehicle_id || ""}${qv ? "&q=" + encodeURIComponent(qv) : ""}`,
    );
  };
  for (const e of qsa("[data-f]", root))
    e.addEventListener("change", applyFilters);
  let st;
  qs("[data-search]", root).addEventListener("input", () => {
    clearTimeout(st);
    st = setTimeout(applyFilters, 450);
  });

  qs("[data-csv]", root).addEventListener("click", () => {
    const bom = "﻿";
    downloadBlob(
      new Blob([bom + toCSV(headers, reportWarning?[...frows,["Açıklama: "+reportWarning,...headers.slice(1).map(()=>"")]]:frows)], {
        type: "text/csv;charset=utf-8",
      }),
      csvName,
    );
    toast("CSV indirildi", "ok");
  });
  qs("[data-pdf]", root).addEventListener("click", async () => {
    const pdf = await import("./pdf.js");
    await pdf.tableReportPdf(
      `${title} Raporu — ${trDate(f.from)} / ${trDate(f.to)}`,
      headers,
      frows,
      total,
      `SAHAPRO_${type}_${f.from}_${f.to}.pdf`,
    );
  });
  qs("[data-share]", root).addEventListener("click", async () => {
    const txt =
      `${title} (${trDate(f.from)}–${trDate(f.to)})\n` +
      frows
        .slice(0, 40)
        .map((r) => r.join(" | "))
        .join("\n") +
      (total ? `\n${total}` : "");
    await shareText(txt);
  });
}

// ================= DAHA FAZLA =================
async function more(ctx) {
  const { root } = ctx;
  const items = [
    ["#/sozlesmeler", "▤", "Sözleşme Belgeleri"],
    ["#/dokum", "▱", "Döküm Sahaları"],
    ["#/ocak", "▱", "Malzeme Ocakları"],
    ["#/yakit", "⛽", "Yakıt"],
    ["#/depo", "🛢", "Depo Tankı"],
    ["#/filo", "🚜", "Filo"],
    ["#/bakim", "🔧", "Bakım"],
    ["#/yedek-parca", "🔋", "Yedek Parça / Garanti"],
    ["#/bakim-takvimi", "🗓", "Bakım Takvimi"],
    ["#/personel", "👷", "Personel"],
    ["#/puantaj", "📅", "Puantaj / Maaş"],
    ["#/izinler", "🏖", "İzinler"],
    ["#/sofor-kur", "📲", "Şoför Bağlantısı"],
    ["#/taseron", "🤝", "Taşeron"],
    ["#/musteriler", "🏢", "Müşteriler"],
    ["#/santiyeler", "📍", "Şantiyeler"],
    ["#/is-sozlesmeleri", "📐", "İş Sözleşmeleri"],
    ["#/malzeme-katsayilari", "⚖", "Malzeme Katsayıları"],
    ["#/raporlar", "📊", "Raporlar"],
    ["#/detayli-rapor", "📑", "Detaylı Raporlar"],
    ["#/nakit", "📈", "Nakit Tahmini"],
    ["#/dokum-hesap", "💳", "Ortak Döküm Hesapları"],
    ["#/fiyat-saglik", "🩺", "Fiyat Sağlığı"],
    ["#/fatura", "🧾", "Faturalanacaklar"],
    ["#/yonetici", "📈", "Yönetici"],
    ["#/belgeler", "🗂", "Belgeler"],
    ["#/tara", "📷", "Belge Tara"],
    ["#/guvenlik", "🛡", "Güvenlik"],
    ["#/veri-sagligi", "🩺", "Veri Sağlığı"],
    ["#/ayarlar?tab=yedek", "💾", "Yedekleme"],
    ["#/fiyat", "🏷", "Fiyat Listesi"],
    ["#/cop", "🗑", "Çöp Kutusu"],
    ["#/ayarlar", "⚙", "Ayarlar"],
  ];
  root.innerHTML =
    appbar("Daha Fazla", "Tüm modüller") +
    '<a class="field-link" href="#/saha-gelen"><b>Saha Gelen Kutusu</b><span>Personel ›</span></a>' +
    '<a class="ultimate-home-link" href="#/saha-akisi"><b>Saha Akışı →</b><small>Günlük saha kayıtları ve hızlı giriş</small></a>' +
    '<button class="ultimate-home-link" data-go="#/isletme-panosu"><b>İşletme Panosu →</b><small>Grafikler, kayıt kaynakları ve kontrol listesi</small></button>' +
    `
    <div style="height:10px"></div>
    <div class="quickgrid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
      ${items.map(([h, ic, t]) => `<button data-go="${h}" style="aspect-ratio:1.05"><span class="ic">${ic}</span>${t}</button>`).join("")}
    </div>
    <div class="card" style="margin-top:14px">
      ${kv("Sürüm", APP_VERSION)}
      ${kv("Veri", "Yalnızca bu cihazda (IndexedDB)")}
      ${kv("Asistan", "Gemini’ye yalnız izinle gönderilir")}
    </div>`;
}
