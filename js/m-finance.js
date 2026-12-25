import {financeRange,financeDrilldown} from './finance-scope.js';
import {financeResultText,financeQualityHTML} from './finance-quality-ui.js';
import {paymentAgenda} from './payment-agenda.js';
import {commercialDesk} from './commercial-desk-core.js';
import {mountFinanceActionQueue} from './finance-action-queue.js';
import {financeIcon,financeToolHTML,financeToolGroup,financeWorkspaceTasks,bindFinanceTools} from './finance-workspace.js';
let bankReturnCash=null; // In-memory form values only; never a saved money record.
import {claimVatItem} from './hakedis-vat.js';
import {priceVehicleContext} from "./core.js";
import { attachmentHTML } from "./attachment-ui.js";
import {pendingFuelSummary} from './historical-fuel.js';
import { customerBankReceipt } from "./enterprise-db.js";
import {hakedisNumber, hakedisItemIssues, assertHakedisItems, hakedisSourcePriceReview} from './hakedis-validation.js';
import {hakedisPreparation} from './hakedis-preparation.js';
import {claimCorrections, claimPdfId, isClaimPdf} from './hakedis-review.js';
import {claimCorrectionHistory, downloadClaimCorrection, downloadOriginalClaimPdf, openClaimCorrection, openClaimFinalReview} from './hakedis-review-ui.js';
import {validDate} from './driver-delivery.js';
import {customerLabel} from './driver-customer.js';
import {priceCompletionDefaults, preparePriceCompletion, completeCustomerPrices} from './price-completion-db.js';
import {entryContext,entryContextHTML,entrySaveHash} from './entry-context.js';
import {bindSafeFormSave} from './safe-form-save.js';
import { kdvRateOf } from "./core.js";
import { customerWorkLines } from "./business.js";
// SAHAPRO SOLO — Finans: Teklif · Fiyat Listesi · Hakediş · Cari · Kasa · Gider
import { createCreditBill, findDuplicates } from "./esnaf.js";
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
  sheetClose,
  toast,
  confirmDialog,
  promptDialog,
  fText,
  fNum,
  fDate,
  fArea,
  fSelect,
  collectForm,
  fmtTL,
  fmtNum,
  trDate,
  todayStr,
  pagedRender,
  go,
  downloadBlob,
  shareText,
} from "./ui.js";
import { customerStatement, statementText, statementCsv } from "./statement.js";
import { resolvePriceSafe, priceDecision, candidateLabel } from "./price-decision.js";
import {
  isActive,
  matchSearch,
  calcQuoteTotals,
  calcHakedisTotals,
  resolvePrice,
  PRICE_VEHICLE_GROUPS,
  priceVehicleScope,
  cariBalance,
  QUOTE_TYPES,
  PAYMENT_METHODS,
  CASH_TYPES,
  EXPENSE_CATEGORIES, expenseCategoryNames,
  REIMBURSEMENT_STATUS,
  WORK_UNITS,
  WORK_TYPES,
  nextCashStatus,
  addDays,
} from "./core.js";

export async function screen(ctx) {
  const sub = ctx.parts[0];
  if (sub === "teklif") return quotes(ctx);
  if (sub === "fiyat") return priceBook(ctx);
  if (sub === "hakedis") return hakedis(ctx);
  if (sub === "cari") return cari(ctx);
  if (sub === "kasa" || sub === "tahsilat") return cash(ctx);
  if (sub === "gider") return expenses(ctx);
  return hub(ctx);
}

function financeCard(value,label,color,route) {
  return `<a class="stat finance-stat ${esc(color)}" data-finance-wide="${value.length>11}" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px" href="${esc(route)}" data-go="${esc(route)}" aria-label="${esc(label)} listesini aç"><span class="l">${esc(label)}</span><span class="v" style="white-space:nowrap;font-size:clamp(16px,5vw,22px)">${esc(value)}</span></a>`;
}

function dumpCostBreakdown(rows) {
  const dump=rows.filter(r=>r.kind==="dokum");
  if(!dump.length)return "";
  const confirmed=dump.reduce((n,r)=>n+(Number(r.confirmed_amount)||0),0);
  const remaining=dump.reduce((n,r)=>n+(Number(r.remaining_estimated_amount)||0),0);
  const unknown=dump.filter(r=>r.remaining_estimated_amount==null).length;
  const unverified=dump.filter(r=>r.unverified).length;
  return `<section class="card" data-dump-cost-summary><h3>Döküm maliyeti</h3>${kv("Kesinleşen",fmtTL(confirmed)+" ₺")}${kv("Kalan tahmin",fmtTL(remaining)+" ₺"+(unknown?" + hesaplanamayan kısım":""))}${kv("Beklenen toplam"+(unknown?" (eksik)":""),fmtTL(confirmed+remaining)+" ₺"+(unknown?" + bilinmeyen tahmin":""))}${unknown||unverified?notice("warn",`${Math.max(unknown,unverified)} kayıtta döküm tahmini doğrulama bekliyor. Bilinmeyen kısım sıfır maliyet değildir; gösterilen toplam eksik olabilir.`):""}<p class="small">Kesinleşen ve tahmini tutar birbirinden ayrıdır. Fiş yalnız kapsadığı seferin tahminini kaldırır. Ortak saha bakiyesi yalnız gerçek yükleme ve kesintilerle değişir.</p></section>`;
}

// ============ FİNANS HUB ============
async function hub(ctx) {
  const { root, db } = ctx;
  const today = todayStr();
  const d = await db.dumpAll();
  const {financePeriod}=await import('./finance-period.js');
  const selected=financePeriod(d,ctx.query||{},today),{from,to}=selected;
  const { costRows } = await import("./costs-core.js");
  const monthCosts=costRows(d,{from,to});
  const cur=selected.summary;
  const {customerVatBreakdowns,receivableVatSummary}=await import('./vat-contract.js');
  const general=receivableVatSummary(customerVatBreakdowns(d));
  const debt=paymentAgenda(d,{today}),validDebt=debt.rows.filter(r=>r.remaining!=null),nearDebt=validDebt.filter(r=>['overdue','today','soon'].includes(r.bucket));
  const debtTotal=validDebt.reduce((n,r)=>n+r.remaining,0),nearDebtTotal=nearDebt.reduce((n,r)=>n+r.remaining,0),debtReview=debt.rows.filter(r=>r.bucket==='review').length;
  const cashDeclaration=await db.metaGet('cash_on_hand'),cashKnown=cashDeclaration&&validDate(cashDeclaration.date)&&cashDeclaration.date<=today&&cashDeclaration.amount!==''&&cashDeclaration.amount!=null&&String(cashDeclaration.amount).trim()!==''&&Number.isFinite(Number(cashDeclaration.amount))&&Number.isSafeInteger(Math.round(Number(cashDeclaration.amount)*100));
  const monthH = cur.work;
  const monthT = cur.collected;
  const monthG = cur.cost;
  const receipts=(d.cash_records||[]).filter(c=>isActive(c)&&c.cash_type==='Müşteriden Para Alındı'&&(!from||c.date>=from)&&c.date<=to);
  const custody=groups=>Math.round(receipts.filter(c=>groups.includes(c.cash_status)).reduce((n,c)=>n+Number(c.amount||0),0)*100)/100;
  const atPersonnel=custody(['PERSONELDE']),waitingHandover=custody(['TESLIM_BILDIRILDI']),atBank=custody(['BANKADA']),atCash=custody(['KASAYA_TESLIM_EDILDI','KASADA']);
  const unknownCustody=receipts.filter(c=>!['PERSONELDE','TESLIM_BILDIRILDI','BANKADA','KASAYA_TESLIM_EDILDI','KASADA'].includes(c.cash_status)).length;
  const items = [
    ["#/sozlesmeler", "▤", "Sözleşme Belgeleri", "şablonlar + imzalar"],
    ["#/teklif-hesap", "🧮", "Teklif Asistanı", "Kaça vermeliyim? Maliyet + geçmiş fiyat"],
    ["#/teklif", "📄", "Teklif", "4 teklif türü + PDF"],
    ["#/hakedis", "📑", "Hakediş", "snapshot + kesinleştirme"],
    ["#/cari", "🏦", "Cari", "müşteri bakiyeleri"],
    ["#/kasa", "💰", "Kasa", "tahsilat akışı"],
    ["#/gider", "💸", "Gider", "fişli takip"],
    ["#/esnaf", "🔧", "Esnaf Hesabı", "usta borçları"],
    ["#/odeme-takibi", "📅", "Ödeme Takibi", "kayıtlı vadeler ve kalan borçlar"],
    ["#/fiyat", "🏷", "Fiyat Listesi", "Tarifeler · toplu fiyatlandırma · vinç tarifesi"],
  ];
  const pendingFuel=pendingFuelSummary(d,{from,to});
  const tasks=financeWorkspaceTasks(d,{today,from,to,summary:cur,notes:await db.metaGet('collect_notes')||{}});
  const taskHTML=t=>`<a class="finance-task" href="${esc(t.href)}"><span><b>${esc(t.title)}</b><small>${esc(t.why)}</small><em>${esc(t.action)} →</em></span></a>`;
  const toolGroups=[['Tahsilat ve cari',['#/cari','#/kasa']],['Hakediş ve ticari belgeler',['#/hakedis','#/teklif','#/sozlesmeler']],['Planlama ve fiyat',['#/teklif-hesap','#/fiyat']],['Gider ve esnaf',['#/gider','#/esnaf']],['Ödeme takibi',['#/odeme-takibi']]];
  root.innerHTML=appbar('Finans','Finans yönetimi')+`<div class="finance-workspace" data-finance-workspace>
    <header class="finance-heading"><div class="finance-heading-top"><span class="finance-eyebrow">İŞLETME YÖNETİMİ</span><button class="finance-find" type="button" data-finance-open-tools>${financeIcon('search')} Araç bul</button></div><h2>Finans masası</h2><p>Tahsilat, ödeme ve hakedişlerinizi tek yerden yönetin.</p></header>
    <nav class="finance-actions" aria-label="Günlük finans işlemleri">
      ${[['#/finans/kasa/new','Tahsilat ekle','receipt'],['#/gider/new','Gider ekle','expense'],['#/hakedis/hazirlik','Hakediş hazırla','document'],['#/cari','Cari hesaplar','account']].map(([href,title,icon])=>`<a href="${href}" class="finance-action">${financeIcon(icon)}<span>${title}</span></a>`).join('')}
    </nav>
    <div class="cp-split cp-links"><a href="#/nakit" data-plan-entry class="ar-entry"><strong>Nakit Akışı ve Ödeme Planı</strong><b aria-hidden="true">›</b></a><a href="#/tahsilat" data-collection-entry class="ar-entry"><strong>Tahsilat ve Alacaklar</strong><b aria-hidden="true">›</b></a></div>
    <details class="finance-panel finance-action-launch" data-finance-more-tasks><summary>Tamamlanacak işler ve diğer kontroller</summary><a class="btn" href="#/santiye-kar">Şantiye ve Müşteri Kârlılığı</a><a class="btn" data-weekly-entry href="#/haftalik-para">Haftalık tahsilat ve ödeme takibi</a><section data-finance-action-queue></section>${tasks.slice(3).map(taskHTML).join('')}</details>
    <section class="finance-overview" data-finance-general><div class="finance-section-head"><h3>Genel müşteri alacağı</h3><span>Tüm tarihler</span></div><a class="finance-receivable" data-commercial-entry href="#/ticari-masa" title="Hakediş ve Tahsilat Masası">${fmtTL(general.balance)} <small>₺</small><span aria-hidden="true">↗</span></a><p class="finance-caption">Kayıtlı alacak toplamıdır; kasa veya banka mevcudu değildir. Hakediş ve Tahsilat Masası için tutara dokunun.</p>
      ${general.issues.length?notice('warn',general.issues.length+' kayıtta ana para / KDV ayrımı kontrol edilmeli. Bilinen tutarlar korundu.'):''}
      <details class="finance-inline-details"><summary>Ana para ve KDV ayrımını gör</summary>${cariMoneyHTML(general,true)}</details>
    </section>
    <details class="finance-panel" data-finance-debt><summary>Kayıtlı satıcı / taşeron borcu · ${fmtTL(debtTotal)} ₺${debtReview?' · '+debtReview+' belge kontrol bekliyor':''}</summary><p class="finance-caption">Bugün itibarıyla · ayrıntı ve kaynaklar</p><div class="finance-custody-grid"><div><span>Kalan alış belgesi borcu</span><b>${fmtTL(debtTotal)} ₺</b></div><div><span>Vadesi geçmiş + 7 gün</span><b>${fmtTL(nearDebtTotal)} ₺</b></div></div><p class="finance-caption"><b>Kasa / banka beyanı: ${cashKnown?fmtTL(Number(cashDeclaration.amount))+' ₺ · '+trDate(cashDeclaration.date)+(cashDeclaration.date===today?'':' · güncel değil'):'Doğrulanmadı'}</b></p><p class="finance-caption">Yalnız kayıtlı alış belgeleri ve bağlı ödemeler. Maaş, vergi, kredi ve kaydı olmayan borçlar dahil değildir.${debtReview?' '+debtReview+' belge kontrol bekliyor; vade toplamına dahil edilmedi.':''}</p><a class="btn" href="#/odeme-takibi">Borçları ve vadeleri incele</a><a class="btn" href="#/saticicari?party_type=contractor">Taşeron carileri</a><a class="btn" href="#/nakit">Kasa / banka beyanını ve nakit tahminini aç</a></details>
    <section class="finance-panel" data-finance-period><div class="finance-section-head"><h3>Dönem özeti</h3><label for="finance-month">${esc(selected.label)}</label></div>
      <div class="finance-period-controls"><input id="finance-month" aria-label="Finans dönemi" data-finance-month type="month" value="${esc(selected.month)}" max="${today.slice(0,7)}"><details><summary>Dönem seçenekleri</summary><div class="finance-period-chips">${[['month','Bu ay'],['last','Geçen ay'],['3m','Son 3 ay'],['all','Tümü']].map(([key,label])=>`<a class="chip ${selected.period===key&&!selected.automatic&&!ctx.query?.month?'on':''}" ${selected.period===key&&!selected.automatic&&!ctx.query?.month?'aria-current="true"':''} href="#/finans?period=${key}">${label}</a>`).join('')}</div></details></div>
      <p class="finance-caption">Kayıtlı tutarlar; KDV hariç/dahil temelleri farklı olabilir. Net ayrım aşağıdadır.</p><p class="finance-caption">${from?esc(trDate(from))+' – ':''}${esc(trDate(to))} · Dönem tutarları</p>
      ${selected.automatic?notice('info','Bu ay henüz hareket yok. Son kayıt bulunan '+selected.label+' gösteriliyor.'):''}${selected.invalid?notice('warn','Geçersiz dönem yerine '+selected.label+' gösterildi.'):''}
      <div class="finance-metrics">${financeCard(fmtTL(monthH),'İş değeri ₺','accent',financeDrilldown('#/isler',{from,to}))}${financeCard(fmtTL(monthT),'Tahsilat ₺','ok',financeDrilldown('#/kasa',{from,to,cash_type:'Müşteriden Para Alındı'}))}${financeCard(fmtTL(monthG),cur.dumpEstimated?'Maliyet · tahmin dahil ₺':'Kayıtlı maliyet ₺','warn',financeDrilldown('#/gider',{from,to}))}</div>
      <div class="finance-result ${!cur.costIncomplete&&cur.profit<0?'finance-result-negative':''}"><span>KDV hariç kayıtlı faaliyet farkı · eksik kontrolüyle</span><strong data-month-profit>${financeResultText(cur)}</strong><small>İş değeri tahsil edilmiş para değildir. Bu fark net dönem kârı değildir; kaydı olmayan giderler, vergi, finansman ve amortismanı kapsamaz.${cur.unpriced?' <a href="#/isler?f=fiyatsiz&period=all">'+cur.unpriced+' işin fiyatı eksik · işleri incele</a>':''}</small></div>
    </section>
    <details class="finance-panel" data-finance-quality-panel ${monthCosts.some(r=>r.kind==='dokum')||cur.dumpUnknown||cur.dumpUnverified?'open':''}><summary>Maliyet ve KDV kontrolü${cur.quality.reasons.length||cur.quality.vatUnknown.length?' · eksikler var':' · ayrıntı'}</summary>${financeQualityHTML(cur)}<section class="finance-analysis"><h4>Masraf ve maliyet ayrıntıları</h4><p class="small muted">Gider ${fmtTL(cur.expense)} · Yakıt ${fmtTL(cur.fuel)} · Bakım ${fmtTL(cur.maint)} · Esnaf ${fmtTL(cur.esnaf)}${cur.dump?' · Döküm '+fmtTL(cur.dump):''} ₺. Ana sayfa grafiğiyle aynı hesap.</p>${dumpCostBreakdown(monthCosts)}</section></details>
    <section class="finance-panel" data-finance-tasks><div class="finance-section-head"><h3>Öncelikli işler</h3><a class="finance-text-link" href="#/odeme-takibi" data-go="#/odeme-takibi">Ödeme takibi →</a></div>
      <p class="finance-caption">${tasks.length} kayıtlı kontrol · Kayıtları inceleyin; bu bölüm ödeme veya kesinleştirme yapmaz.</p>
      ${tasks.slice(0,3).map(taskHTML).join('')||'<p class="finance-empty">Bu kontrollerde bekleyen iş görünmüyor. Kaydı olmayan borçlar bu değerlendirmeye dahil değildir.</p>'}

    </section>
    <section class="finance-panel" data-finance-custody><div class="finance-section-head"><h3>Tahsilatın bulunduğu yer</h3><span>${esc(selected.label)}</span></div>
      <div class="finance-custody-grid">${[['Personelde',atPersonnel],['Teslim bildirildi · onay bekliyor',waitingHandover],['Kasaya teslim edilmiş',atCash],['Banka kaydı',atBank]].map(([label,value])=>`<div><span>${esc(label)}</span><b>${fmtTL(value)} ₺</b></div>`).join('')}</div>
      <p class="finance-caption">Seçili dönemin tahsilat kayıtlarıdır; toplam kasa / banka bakiyesi değildir. Personeldeki para ile kasaya teslim ayrı izlenir.</p>
      ${unknownCustody?notice('warn',unknownCustody+' tahsilatta paranın bulunduğu durum kayıtlı değil; kasa/banka toplamına varsayımla eklenmedi.'):''}<a class="finance-text-link" href="${financeDrilldown('#/kasa',{from,to,cash_type:'Müşteriden Para Alındı'})}">Tahsilat ve teslim kayıtları →</a>
    </section>
    ${cur.financialReview?notice('warn',cur.financialReview+' işte hakediş kaynağı doğrulanamadı; kayıtlı değerler korunarak gösterildi.')+'<a class="btn" href="#/veri-sagligi">Veri Sağlığı</a>':''}
    ${pendingFuel.count?notice('warn',pendingFuel.warning):''}
    <section class="finance-panel finance-directory"><div class="finance-section-head"><h3>Finans araçları</h3><span>Arayın veya grupları açın</span></div><label class="finance-search-label" for="finance-tool-search">Araç bul</label><div class="finance-search">${financeIcon('search')}<input id="finance-tool-search" type="search" data-finance-search placeholder="Banka, fatura, ödeme…" autocomplete="off"><button type="button" data-finance-search-clear aria-label="Araç aramasını temizle">Temizle</button></div><p class="finance-caption" data-finance-search-status role="status" aria-live="polite"></p>
      <details data-finance-tools><summary>Tüm finans araçları</summary>
      ${toolGroups.map(([title,routes])=>financeToolGroup(title,routes.map(route=>{const item=items.find(i=>i[0]===route);return financeToolHTML(route,item[2],({'#/hakedis':'Hazırlık, KDV seçimi ve PDF','#/teklif':'Teklif hazırlama ve PDF','#/kasa':'Tahsilat ve kasa teslimi'})[route]||item[3]);}).join(''))).join('')}
      ${financeToolGroup('Plan ve raporlar',[['#/tahsilat','Tahsilat takibi','Alacaklar ve ödeme sözleri'],['#/nakit','Nakit akışı ve ödeme planı','Nakit tahmini ve senaryo'],['#/fatura','Faturalanacaklar','Faturasız işlerin dökümü'],['#/fiyat-saglik','Fiyat sağlığı','Fiyat ve maliyet incelemesi']].map(r=>financeToolHTML(...r)).join(''))}
      <div data-finance-enterprise-tools></div></details>
    </section></div>`;
  const periodPanel=qs('[data-finance-period]',root);root.querySelector('.finance-actions').insertAdjacentElement('afterend',periodPanel);
  qs('[data-finance-month]',root).onchange=e=>{if(e.target.value)ctx.go('#/finans?month='+encodeURIComponent(e.target.value));};
  await mountFinanceActionQueue(ctx,commercialDesk(d,{from:from||'0001-01-01',to,today,notes:await db.metaGet('collect_notes')||{}}),d);
  bindFinanceTools(root);
}

// ============ TEKLİF ============
async function quotes(ctx) {
  const sub = ctx.parts[1];
  if (sub === "new") return quoteForm(ctx, null);
  if (sub && ctx.parts[2] === "edit") return quoteForm(ctx, sub);
  if (sub) return quoteDetail(ctx, sub);
  const { root, db, names } = ctx;
  const rows = (await db.getAll("quotes"))
    .filter(isActive)
    .sort((a, b) => (b.quote_no || 0) - (a.quote_no || 0));
  root.innerHTML =
    appbar("Teklifler", `${rows.length} teklif`) +
    `
    <div style="height:10px"></div><div data-list></div>
    <div class="actionbar"><button class="btn primary" data-go="#/teklif-hesap">🧮 Teklif Asistanı</button><button class="btn" data-go="#/teklif/new">+ Boş Teklif</button></div>`;
  const listEl = qs("[data-list]", root);
  if (!rows.length)
    listEl.innerHTML = emptyState(
      "📄",
      "Henüz teklif yok",
      '<button class="btn primary" data-go="#/teklif/new">+ Teklif</button>',
    );
  else
    pagedRender(listEl, rows, (t) => {
      const tot = calcQuoteTotals(t);
      return li({
        ic: "📄",
        href: "#/teklif/" + t.id,
        t1: `#${String(t.quote_no || 0).padStart(4, "0")} · ${esc(names.customers[t.customer_id] || "—")}`,
        t2: `${trDate(t.date)} · ${t.type}`,
        badgeHtml: statusBadge(t.status || "Taslak"),
        end: tot.show_total
          ? `<div class="amt nowrap">${fmtTL(tot.grand)} ₺</div>`
          : `<div class="tiny muted">toplam yok</div>`,
      });
    });
}

function quoteTypeNote(type) {
  if (type === "UNIT_PRICE")
    return "Birim fiyat teklifidir — satır fiyatları toplanmaz, toplam gösterilmez.";
  if (type === "ALTERNATIVE")
    return "Alternatifli teklif — alternatifler birbirine EKLENMEZ.";
  if (type === "LUMP_SUM") return "Götürü bedel — anlaşılan toplam esastır.";
  return "Miktar × birim fiyat üzerinden hesaplanır.";
}

async function quoteForm(ctx, editId) {
  const { root, db } = ctx;
  const [customers, sites] = await Promise.all([
    db.listActive("customers"),
    db.listActive("sites"),
  ]);
  const rec = editId ? await db.get("quotes", editId) : null;
  const v = rec || {
    type: "QUANTITY_BASED",
    items: [{ label: "", unit: "Sefer", quantity: 1, unit_price: "" }],
    kdv_rate: 20,
  };
  let items = JSON.parse(JSON.stringify(v.items || []));

  root.innerHTML =
    appbar(
      editId ? "Teklif Düzenle" : "+ Teklif",
      editId ? "#" + String(rec.quote_no).padStart(4, "0") : "No otomatik",
    ) +
    `
    <form data-form novalidate>
      ${fDate("Tarih", "date", v.date)}
      <div class="formgrid2">
        ${fSelect(
          "Müşteri",
          "customer_id",
          customers.map((c) => ({ v: c.id, t: customerLabel(c, customers) })),
          v.customer_id,
          { req: true },
        )}
        ${fSelect(
          "Şantiye",
          "site_id",
          sites.map((s) => ({ v: s.id, t: s.name })),
          v.site_id,
        )}
      </div>
      <div class="field"><label>Teklif Türü</label><div class="chiprow" data-types>
        ${QUOTE_TYPES.map((t) => `<button type="button" class="chip ${v.type === t ? "on" : ""}" data-type="${t}">${t}</button>`).join("")}
      </div><div class="hint" data-typenote>${quoteTypeNote(v.type)}</div></div>
      <div class="section-title">Kalemler</div>
      <div data-items></div>
      <button type="button" class="btn ghost sm" data-additem>+ Kalem Ekle</button>
      <div class="formgrid2" style="margin-top:12px">
        ${fNum("KDV %", "kdv_rate", v.kdv_rate ?? 20)}
        <div class="field" data-lump style="display:${v.type === "LUMP_SUM" ? "block" : "none"}"><label>Anlaşılan Toplam (₺)</label><input type="number" name="lump_total" value="${v.lump_total ?? ""}" step="any"></div>
      </div>
      ${fDate("Geçerlilik tarihi", "valid_until", v.valid_until || "", false)}
      ${["contact", "phone", "email", "title", "payment_terms", "maturity", "schedule", "delivery_time", "fuel_terms", "dump_terms"].map((k) => fText({ contact: "Yetkili", phone: "Telefon", email: "E-posta", title: "Teklif başlığı", payment_terms: "Ödeme şartı", maturity: "Vade", schedule: "İş programı", delivery_time: "Teslim süresi", fuel_terms: "Mazot dahil/hariç", dump_terms: "Döküm dahil/hariç" }[k], k, v[k] || "")).join("")}
      ${["scope", "special_terms", "general_terms"].map((k) => fArea({ scope: "İş kapsamı", special_terms: "Özel şartlar", general_terms: "Genel şartlar" }[k], k, v[k] || "")).join("")}
      ${fArea("Notlar (PDF'te görünür)", "notes", v.notes || "")}
      <div data-preview></div>
    </form>
    <div class="actionbar"><button class="btn primary" data-save>Kaydet</button></div>`;

  let type = v.type || "QUANTITY_BASED";
  const itemsEl = qs("[data-items]", root);
  function renderItems() {
    itemsEl.innerHTML = items
      .map(
        (it, i) => `
      <div class="card" style="padding:10px">
        <div class="row" style="gap:6px;margin-bottom:6px">
          <input type="text" class="grow" data-i="${i}" data-k="label" value="${esc(it.label)}" placeholder="Kalem (ör. Hafriyat nakliye)" style="min-height:42px;background:var(--bg2);border:1.5px solid var(--border);border-radius:10px;color:var(--text);padding:8px 10px">
          <button type="button" class="btn sm danger" data-del="${i}">✕</button>
        </div>
        <div class="row" style="gap:6px">
          <select data-i="${i}" data-k="unit" style="flex:1;min-height:42px;background:var(--bg2);border:1.5px solid var(--border);border-radius:10px;color:var(--text)">${WORK_UNITS.map((u) => `<option ${u === it.unit ? "selected" : ""}>${u}</option>`).join("")}</select>
          ${type === "QUANTITY_BASED" ? `<input type="number" data-i="${i}" data-k="quantity" value="${it.quantity}" step="any" placeholder="Miktar" style="width:80px;min-height:42px;background:var(--bg2);border:1.5px solid var(--border);border-radius:10px;color:var(--text);padding:8px">` : ""}
          <input type="number" data-i="${i}" data-k="unit_price" value="${it.unit_price}" step="any" placeholder="Birim ₺" style="width:110px;min-height:42px;background:var(--bg2);border:1.5px solid var(--border);border-radius:10px;color:var(--text);padding:8px">
        </div>
      </div>`,
      )
      .join("");
    preview();
  }
  function preview() {
    const q = {
      type,
      items,
      kdv_rate: Number(qs("input[name=kdv_rate]", root).value) || 0,
      lump_total: Number(qs("input[name=lump_total]", root)?.value) || 0,
    };
    const tot = calcQuoteTotals(q);
    qs("[data-preview]", root).innerHTML = tot.show_total
      ? `<div class="card" style="margin-top:12px">${kv("Ara Toplam", fmtTL(tot.subtotal) + " ₺")}${kv("KDV %" + tot.kdv_rate, fmtTL(tot.kdv) + " ₺")}${kv("<b>GENEL TOPLAM</b>", fmtTL(tot.grand) + " ₺")}</div>`
      : `<div class="notice info" style="margin-top:12px"><span>ℹ</span><span>${quoteTypeNote(type)}</span></div>`;
  }
  qs("[data-types]", root).addEventListener("click", (e) => {
    const b = e.target.closest("[data-type]");
    if (!b) return;
    type = b.dataset.type;
    qsa("[data-type]", root).forEach((x) => x.classList.toggle("on", x === b));
    qs("[data-typenote]", root).textContent = quoteTypeNote(type);
    qs("[data-lump]", root).style.display =
      type === "LUMP_SUM" ? "block" : "none";
    renderItems();
  });
  itemsEl.addEventListener("input", (e) => {
    const t = e.target.closest("[data-i]");
    if (!t) return;
    const i = Number(t.dataset.i),
      k = t.dataset.k;
    items[i][k] = k === "quantity" || k === "unit_price" ? t.value : t.value;
    if (k !== "label") preview();
  });
  itemsEl.addEventListener("click", (e) => {
    const d = e.target.closest("[data-del]");
    if (!d) return;
    items.splice(Number(d.dataset.del), 1);
    renderItems();
  });
  qs("[data-additem]", root).addEventListener("click", () => {
    items.push({ label: "", unit: "Sefer", quantity: 1, unit_price: "" });
    renderItems();
  });
  qs("input[name=kdv_rate]", root).addEventListener("input", preview);
  const lumpEl = qs("input[name=lump_total]", root);
  if (lumpEl) lumpEl.addEventListener("input", preview);
  renderItems();

  qs("[data-save]", root).addEventListener("click", async () => {
    const val = collectForm(qs("[data-form]", root));
    if (!val.customer_id) {
      toast("Müşteri seçin", "err");
      return;
    }
    const clean = items.filter((it) => it.label && it.unit_price !== "");
    if (!clean.length && type !== "LUMP_SUM") {
      toast("En az bir kalem girin", "err");
      return;
    }
    if (type === "LUMP_SUM" && !Number(val.lump_total)) {
      toast("Anlaşılan toplamı girin", "err");
      return;
    }
    const fields = {
      ...Object.fromEntries(
        [
          "valid_until",
          "contact",
          "phone",
          "email",
          "title",
          "payment_terms",
          "maturity",
          "schedule",
          "delivery_time",
          "fuel_terms",
          "dump_terms",
          "scope",
          "special_terms",
          "general_terms",
        ].map((k) => [k, val[k] || ""]),
      ),
      date: val.date,
      customer_id: val.customer_id,
      site_id: val.site_id || null,
      type,
      items: clean.map((it) => ({
        ...it,
        quantity: Number(it.quantity) || 0,
        unit_price: Number(it.unit_price) || 0,
      })),
      kdv_rate: Number(val.kdv_rate) || 0,
      lump_total: Number(val.lump_total) || 0,
      notes: val.notes || "",
    };
    if (editId) {
      await db.saveExisting("quotes", rec, fields, "Teklif düzenlendi");
      toast("Teklif güncellendi", "ok");
      go("#/teklif/" + editId);
    } else {
      const no = await db.nextSeq("quote");
      const created = await db.saveNew("quotes", {
        ...fields,
        quote_no: no,
        status: "Taslak",
      });
      toast("Teklif #" + String(no).padStart(4, "0") + " kaydedildi", "ok");
      go("#/teklif/" + created.id);
    }
  });
}

async function quoteDetail(ctx, id) {
  const { root, db, names } = ctx;
  const t = await db.get("quotes", id);
  if (!t) {
    root.innerHTML = appbar("Teklif") + emptyState("📄", "Teklif yok");
    return;
  }
  const tot = calcQuoteTotals(t);
  const [{ dealChainModel }, { dealChainHtml }] = await Promise.all([import("./deal-chain-core.js"), import("./deal-chain-ui.js")]);
  const chain = dealChainModel(await db.dumpAll(), id);
  root.innerHTML =
    appbar("Teklif #" + String(t.quote_no).padStart(4, "0"), trDate(t.date), {
      right: statusBadge(t.status || "Taslak"),
    }) +
    `
    <div style="height:10px"></div>
    <div class="card">
      ${kv("Müşteri", names.customers[t.customer_id] || "—")}
      ${kv("Şantiye", names.sites[t.site_id] || "—")}
      ${kv("Tür", t.type)}
      <div class="divider"></div>
      ${tot.lines.map((l) => kv(esc(l.label) + (t.type === "QUANTITY_BASED" ? ` (${fmtNum(l.quantity)} ${l.unit})` : ` (${l.unit})`), fmtTL(l.unit_price) + " ₺" + (l.line_total != null ? " = " + fmtTL(l.line_total) + " ₺" : ""))).join("")}
      <div class="divider"></div>
      ${tot.show_total ? kv("Ara Toplam", fmtTL(tot.subtotal) + " ₺") + kv("KDV %" + tot.kdv_rate, fmtTL(tot.kdv) + " ₺") + kv("GENEL TOPLAM", fmtTL(tot.grand) + " ₺") : `<div class="notice info"><span>ℹ</span><span>${quoteTypeNote(t.type)}</span></div>`}
      ${t.notes ? kv("Notlar", t.notes) : ""}
    </div>
    ${dealChainHtml(chain)}
    <div class="actionbar">
      <button class="btn primary" data-pdf>PDF</button>
      ${t.status === "Taslak" ? `<button class="btn" data-go="#/teklif/${id}/edit">Düzenle</button>` : ""}
      <button class="btn" data-status>Durum</button><button class="btn" data-revision>Teklif Revizyonu</button><button class="btn" data-go="#/teklif-karsilastir?customer_id=${t.customer_id}">Karşılaştır</button>
      ${t.status === "Kabul" ? '<button class="btn primary" data-contract>Sözleşme Oluştur</button>' : ""}
      ${t.status === "Kabul" || t.status === "Gönderildi" ? '<button class="btn" data-qrules>🏷 Fiyat listesine yaz</button>' : ""}
    </div>`;
  // Kabul edilen teklifin fiyatları fiyat listesine: o müşterinin yeni işleri kendiliğinden fiyatlanır
  const writeRules = async () => {
    const { quoteRules } = await import("./quote-core.js");
    const pr = await import("./price-rule-core.js");
    const rules = quoteRules(t);
    if (!rules.length) return toast("Yazılacak birim fiyat yok (müşteri, birim ve fiyat gerekli)", "err");
    const d0 = await db.dumpAll();
    let n = 0;
    for (const r of rules) {
      const { label, ...rule } = r;
      const old = pr.sameRule(d0, rule);
      if (old) await db.saveExisting("price_book", old, { price: rule.price, kdv_rate: rule.kdv_rate, kdv_included: false }, "Teklif #" + t.quote_no + " kabul");
      else await db.saveNew("price_book", { ...rule, active: true, note: "Teklif #" + t.quote_no + ": " + label }, "Teklif #" + t.quote_no + " kabul");
      n++;
    }
    await db.saveExisting("quotes", await db.get("quotes", t.id), { rules_written_at: new Date().toISOString() }, "Fiyat listesine yazıldı");
    toast(n + " fiyat kuralı yazıldı — yeni işler bu fiyatla gelir", "ok");
  };
  qs("[data-qrules]", root)?.addEventListener("click", async () => {
    if (await confirmDialog("Fiyat listesine yazılsın mı?", `${names.customers[t.customer_id] || "Müşteri"} için teklifteki birim fiyatlar (KDV hariç) fiyat listesine yazılır; aynı kural varsa güncellenir.`, "Yaz")) await writeRules();
  });
  qs("[data-pdf]", root).addEventListener("click", async () => {
    const pdf = await import("./pdf.js");
    await pdf.quotePdf(t, names, tot);
  });
  qs("[data-revision]", root)?.addEventListener("click", async () => {
    const fields = structuredClone(t);
    for (const k of [
      "id",
      "created_at",
      "updated_at",
      "source",
      "deleted_at",
      "schema_version",
    ])
      delete fields[k];
    const revision = await db.saveNew("quotes", {
      ...fields,
      quote_no: await db.nextSeq("quote"),
      status: "Taslak",
      revision_of: t.revision_of || t.id,
      revision_no: (t.revision_no || 1) + 1,
    });
    go("#/teklif/" + revision.id + "/edit");
  });
  qs("[data-contract]", root)?.addEventListener("click", async () => {
    const { contractFromQuote } = await import("./business.js");
    const c = contractFromQuote(t, await db.nextSeq("contract"));
    await db.put("contracts", c);
    go("#/sozlesmeler/" + c.id);
  });
  qs("[data-status]", root).addEventListener("click", () => {
    const sh = sheet(
      `<h3>Teklif Durumu</h3>` +
        ["Taslak", "Gönderildi", "Kabul", "Red", "İptal"]
          .map(
            (s) =>
              `<button class="btn block ${s === t.status ? "primary" : ""}" style="margin-bottom:8px" data-s="${s}">${s}</button>`,
          )
          .join(""),
    );
    sh.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-s]");
      if (!b) return;
      await db.saveExisting(
        "quotes",
        t,
        { status: b.dataset.s, ...(b.dataset.s === "Gönderildi" && !t.sent_at ? { sent_at: new Date().toISOString() } : {}) },
        "Durum: " + b.dataset.s,
      );
      (await import("./ui.js")).sheetClose();
      if (b.dataset.s === "Kabul" && !t.rules_written_at && (await confirmDialog("Teklif kabul edildi 👍", "Teklifteki fiyatlar fiyat listesine yazılsın mı? Bu müşterinin yeni işleri kendiliğinden bu fiyatla gelir.", "Evet, yaz"))) await writeRules();
      ctx.reload();
    });
  });
}

// ============ FİYAT LİSTESİ ============
async function priceBook(ctx) {
  const { root, db, names } = ctx;
  if (ctx.parts[1] === "new" || ctx.parts[2] === "edit")
    return priceForm(ctx, ctx.parts[2] === "edit" ? ctx.parts[1] : null);
  const rows = (await db.getAll("price_book")).filter(isActive);
  const crane = {
    first: await db.metaGet("crane_first_hour"),
    next: await db.metaGet("crane_next_hour"),
  };
  root.innerHTML =
    appbar(
      "Fiyat Listesi",
      "Öncelik: müşteri+şantiye › müşteri › genel › manuel",
    ) +
    `
    <div class="card" style="margin-top:10px">
      <div class="row between"><span class="strong">Vinç tarifesi</span><span class="badge accent">ilk ${fmtTL(crane.first)} ₺ + sonraki ${fmtTL(crane.next)} ₺/saat</span></div>
      <div class="tiny muted" style="margin-top:4px">Ayarlar → Finans bölümünden değiştirilebilir.</div>
    </div>
    <div data-list></div>
    <div class="actionbar"><a class="btn" href="#/toplu-fiyat">Toplu Fiyatlandırma</a><button class="btn primary" data-go="#/fiyat/new">+ Fiyat Ekle</button></div>`;
  const listEl = qs("[data-list]", root);
  if (!rows.length) listEl.innerHTML = emptyState("🏷", "Fiyat yok");
  else
    listEl.innerHTML = rows
      .map((p) =>
        li({
          ic: "🏷",
          href: `#/fiyat/${p.id}/edit`,
          t1: esc(p.work_type || names.vehicles[p.vehicle_id] || "Genel"),
          t2: `${esc(priceVehicleScope(p, names.vehicles))} · ${p.customer_id ? esc(names.customers[p.customer_id] || "") + " · " : ""}${p.site_id ? esc(names.sites[p.site_id] || "") + " · " : ""}${p.valid_from ? trDate(p.valid_from) + "→" + (p.valid_to ? trDate(p.valid_to) : "∞") : "sürekli"} · KDV %${p.kdv_rate ?? 20}${p.kdv_included ? " dahil" : " +KDV"}`,
          end:
            p.formula === "CRANE_FIRST_HOUR"
              ? '<span class="badge accent">vinç formülü</span>'
              : `<span class="amt nowrap">${fmtTL(p.price)} ₺/${esc(p.unit)}</span>`,
        }),
      )
      .join("");
}

async function priceForm(ctx, editId) {
  const { root, db, query = {} } = ctx;
  const [customers, sites, vehicles] = await Promise.all([
    db.listActive("customers"),
    db.listActive("sites"),
    db.listActive("vehicles"),
  ]);
  const rec = editId ? await db.get("price_book", editId) : null;
  const v = rec || {
    unit: "Sefer",
    kdv_rate: 20,
    kdv_included: false,
    active: true,
    customer_id: query.customer_id || null,
    site_id: query.site_id || null,
  };
  const scope = v.vehicle_id
    ? "VEHICLE"
    : v.vehicle_type
      ? "TYPE"
      : v.vehicle_group || "ALL";
  root.innerHTML =
    appbar(
      editId ? "Fiyat Düzenle" : "+ Fiyat",
      'Boş bırakılan alan "hepsi" demektir',
    ) +
    `
    <form data-form novalidate>
      ${fSelect(
        "Fiyat uygulanacak araçlar",
        "vehicle_scope",
        [
          { v: "ALL", t: "Tüm araç / makineler" },
          ...Object.entries(PRICE_VEHICLE_GROUPS).map(([v, g]) => ({
            v,
            t: g.label,
          })),
          { v: "VEHICLE", t: "Belirli araç / plaka" },
          { v: "TYPE", t: "Belirli araç / makine türü" },
        ],
        scope,
        { empty: false },
      )}
      <div class="notice" data-group-help hidden>Bu fiyat, kartında Tür alanı Kamyon veya Tır/Çekici olarak tanımlı araçlara uygulanır. Plaka seçmeniz gerekmez; gruba sonradan eklenen araçlar da aynı fiyatı kullanır. Türü belirtilmemiş araçlar otomatik gruba alınmaz.</div>
      ${fSelect(
        "Belirli Araç / Plaka",
        "vehicle_id",
        vehicles.map((x) => ({ v: x.id, t: x.name })),
        v.vehicle_id,
      )}
      ${fSelect("İş Türü", "work_type", WORK_TYPES, v.work_type)}
      ${fText("Araç / makine türü (opsiyonel)", "vehicle_type", v.vehicle_type || "")}
      ${fText("Malzeme (opsiyonel)", "material", v.material || "")}
      <div class="formgrid2">${fNum("Mesafe alt sınır (km)", "distance_min", v.distance_min ?? "", { step: "any" })}${fNum("Mesafe üst sınır (km)", "distance_max", v.distance_max ?? "", { step: "any" })}</div>
      <div class="formgrid2">
        ${fSelect("Birim", "unit", WORK_UNITS, v.unit, { empty: false })}
        ${fNum("Fiyat (₺)", "price", v.price ?? "")}
      </div>
      <div class="formgrid2">
        ${fNum("KDV %", "kdv_rate", v.kdv_rate ?? 20)}
        ${fSelect(
          "KDV Durumu",
          "kdv_included",
          [
            { v: "0", t: "+KDV (hariç)" },
            { v: "1", t: "KDV dahil" },
          ],
          v.kdv_included ? "1" : "0",
          { empty: false },
        )}
      </div>
      <div class="formgrid2">
        ${fSelect(
          "Müşteri (özel)",
          "customer_id",
          customers.map((c) => ({ v: c.id, t: customerLabel(c, customers) })),
          v.customer_id,
        )}
        ${fSelect(
          "Şantiye (özel)",
          "site_id",
          sites.map((s) => ({ v: s.id, t: s.name })),
          v.site_id,
        )}
      </div>
      <div class="formgrid2">
        ${fDate("Geçerlilik Başlangıç", "valid_from", v.valid_from || "", false)}
        ${fDate("Geçerlilik Bitiş", "valid_to", v.valid_to || "", false)}
      </div>
      ${fSelect(
        "Hesap",
        "formula",
        [
          { v: "", t: "Normal (miktar × fiyat)" },
          { v: "CRANE_FIRST_HOUR", t: "Vinç: ilk saat + sonraki saat" },
        ],
        v.formula || "",
        { empty: false },
      )}
      <div data-crane style="display:${v.formula === "CRANE_FIRST_HOUR" ? "block" : "none"}">
        <div class="formgrid2">
          ${fNum("İlk Saat (₺)", "first_hour_price", v.first_hour_price ?? "")}
          ${fNum("Sonraki Saat (₺)", "next_hour_price", v.next_hour_price ?? "")}
        </div>
        <div class="hint" style="margin-bottom:10px">Boş bırakılırsa Ayarlar\'daki genel vinç tarifesi kullanılır.</div>
      </div>
    </form>
    <div class="actionbar">
      <button class="btn primary" data-save>Kaydet</button>
      ${editId ? '<button class="btn danger" data-del>Sil</button>' : ""}
    </div>`;
  const updateScope = () => {
    const selected = qs("[name=vehicle_scope]", root).value;
    for (const [field, applicable] of [
      ["vehicle_id", selected === "VEHICLE"],
      ["vehicle_type", selected === "TYPE"],
    ]) {
      const input = qs("[name=" + field + "]", root);
      input.closest(".field").hidden = !applicable;
      input.disabled = !applicable;
    }
    const help = qs("[data-group-help]", root);
    help.hidden = !PRICE_VEHICLE_GROUPS[selected];
    if (!help.hidden)
      help.textContent = `${PRICE_VEHICLE_GROUPS[selected].label}: araç kartındaki Tür bilgisiyle eşleşir. Plaka seçmeniz gerekmez; yeni uygun araçlar da aynı fiyatı kullanır. Türü belirtilmemiş araçlar otomatik gruba alınmaz.`;
  };
  qs("[name=vehicle_scope]", root).addEventListener("change", updateScope);
  updateScope();
  qs("select[name=formula]", root).addEventListener("change", (e) => {
    qs("[data-crane]", root).style.display =
      e.target.value === "CRANE_FIRST_HOUR" ? "block" : "none";
  });
  qs("[data-save]", root).addEventListener("click", async () => {
    const val = collectForm(qs("[data-form]", root));
    if (
      val.formula !== "CRANE_FIRST_HOUR" &&
      (val.price === "" ||
        !Number.isFinite(Number(val.price)) ||
        Number(val.price) < 0)
    ) {
      toast("Fiyat girin", "err");
      return;
    }
    if (
      (val.vehicle_scope === "VEHICLE" && !val.vehicle_id) ||
      (val.vehicle_scope === "TYPE" && !val.vehicle_type?.trim())
    ) {
      toast("Seçilen kapsam için araç veya tür seçin", "err");
      return;
    }
    const fields = {
      vehicle_id: val.vehicle_scope === "VEHICLE" ? val.vehicle_id : null,
      vehicle_group: PRICE_VEHICLE_GROUPS[val.vehicle_scope]
        ? val.vehicle_scope
        : null,
      work_type: val.work_type || null,
      unit: val.unit,
      vehicle_type:
        val.vehicle_scope === "TYPE" ? val.vehicle_type.trim() : null,
      material: val.material || null,
      distance_min: val.distance_min !== "" ? Number(val.distance_min) : null,
      distance_max: val.distance_max !== "" ? Number(val.distance_max) : null,
      price: Number(val.price) || 0,
      kdv_rate: kdvRateOf(val.kdv_rate),
      kdv_included: val.kdv_included === "1",
      customer_id: val.customer_id || null,
      site_id: val.site_id || null,
      valid_from: val.valid_from || null,
      valid_to: val.valid_to || null,
      formula: val.formula || null,
      first_hour_price: val.first_hour_price
        ? Number(val.first_hour_price)
        : null,
      next_hour_price: val.next_hour_price ? Number(val.next_hour_price) : null,
      active: true,
    };
    if (fields.kdv_rate == null) return toast("KDV oranını yazın (KDV'siz fiyat için 0)", "err");
    try {
      if (editId)
        await db.saveExisting("price_book", rec, fields, "Fiyat güncellendi");
      else await db.saveNew("price_book", fields, "Fiyat eklendi");
      toast("Fiyat kaydedildi", "ok");
      go("#/fiyat");
    } catch (e) {
      toast(e.message, "err");
    }
  });
  const del = qs("[data-del]", root);
  if (del)
    del.addEventListener("click", async () => {
      const ok = await confirmDialog(
        "Fiyat silinsin mi?",
        "Eski kesinleşmiş belgeler etkilenmez (snapshot).",
        "Sil",
        true,
      );
      if (!ok) return;
      await db.softDelete("price_book", editId, "Kullanıcı sildi");
      toast("Silindi", "ok");
      go("#/fiyat");
    });
}

// ============ HAKEDİŞ ============
async function hakedis(ctx) {
  const sub = ctx.parts[1];
  if (sub === "hazirlik") return (await import('./hakedis-preparation-ui.js')).screen(ctx);
  if (sub === "new") return hakedisNew(ctx);
  if (sub) return hakedisDetail(ctx, sub);
  const { root, db, names } = ctx;
  const rows = (await db.getAll("hakedis"))
    .filter(isActive)
    .sort((a, b) => (b.hakedis_no || 0) - (a.hakedis_no || 0));
  root.innerHTML =
    appbar("Hakediş", `${rows.length} kayıt`) +
    `
    <a class="card" style="display:block;color:inherit;text-decoration:none" data-commercial-entry href="#/ticari-masa"><b>Hakediş ve Tahsilat Masası ›</b><p class="small">Tüm müşterilerde hazırlık ve tahsilat öncelikleri</p></a><div style="height:10px"></div><a class="card" style="display:block" href="#/hakedis/hazirlik" data-prep-entry><div class="strong">Hakediş hazırlığı ›</div><p class="small">Müşteri ve dönem seç · hazır işleri, eksikleri ve kontrol gerektiren kayıtları gör</p></a><div data-list></div>
    <div class="actionbar"><button class="btn primary" data-go="#/hakedis/new">+ Hakediş Oluştur</button></div>`;
  const listEl = qs("[data-list]", root);
  if (!rows.length)
    listEl.innerHTML = emptyState(
      "📑",
      "Hakediş yok",
      '<button class="btn primary" data-go="#/hakedis/new">+ Hakediş</button>',
    );
  else
    pagedRender(listEl, rows, (h) =>
      li({
        ic: "📑",
        href: "#/hakedis/" + h.id,
        t1: `#${String(h.hakedis_no || 0).padStart(6, "0")} · ${esc(names.customers[h.customer_id] || "—")}`,
        t2: `${trDate(h.date_from)} – ${trDate(h.date_to)} · ${(h.items || []).length} kalem`,
        badgeHtml: statusBadge(h.status || "Taslak"),
        end: `<div class="amt nowrap">${fmtTL(h.grand_total)} ₺</div>`,
      }),
    );
}

async function hakedisNew(ctx) {
  const { root, db, names } = ctx;
  let data = await db.dumpAll();
  let customers=(data.customers||[]).filter(isActive),sites=(data.sites||[]).filter(isActive),works=data.work_records||[],pricebook=(data.price_book||[]).filter(isActive),allHak=data.hakedis||[],vehicles=(data.vehicles||[]).filter(isActive);
  const today = todayStr();
  const inActiveHak = new Set();
  for (const h of allHak.filter((h) => isActive(h) && h.status !== "İptal"))
    for (const it of h.items || []) inActiveHak.add(it.work_record_id);
  const crane = {
    first: await db.metaGet("crane_first_hour"),
    next: await db.metaGet("crane_next_hour"),
  };
  let selected = new Map(), listedWorkSources = new Map(), listedScope = null, creating = false, fetchVersion = 0; // work_id → {unit_price, kdv_rate}

  root.innerHTML =
    appbar("+ Hakediş", "İşleri seç · fiyatlar snapshot olarak kopyalanır") +
    `
    <div class="card" style="margin-top:10px">
      ${fSelect(
        "Müşteri *",
        "customer_id",
        customers.map((c) => ({ v: c.id, t: customerLabel(c, customers) })),
        ctx.query?.customer_id || "",
        { req: true },
      )}
      ${fSelect(
        "Şantiye",
        "site_id",
        sites.map((s) => ({ v: s.id, t: s.name })),
        ctx.query?.site_id || "",
      )}
      <div class="formgrid2">
        ${fDate("Başlangıç", "date_from", validDate(ctx.query?.date_from) ? ctx.query.date_from : today.slice(0, 8) + "01")}
        ${fDate("Bitiş", "date_to", validDate(ctx.query?.date_to) ? ctx.query.date_to : today)}
      </div>
      <label class="row" style="gap:8px;margin:12px 0"><input type="checkbox" data-claim-vat> Hakedişe KDV ekle (kayıtlı fiyat oranlarıyla)</label>
      <p class="small muted">KDV yalnız bu seçimle ve hakediş kesinleştirilince cariye eklenir. Seçmezseniz hakediş ana para üzerinden hazırlanır. Kesinleşmiş hakedişler değişmez.</p>
      <button class="btn block" data-fetch>İşleri Getir</button>
      <label class="row small" style="margin-top:10px;gap:8px"><input type="checkbox" data-ready-only ${ctx.query?.ready_only==='1'?'checked':''}> Yalnız hazırlık kontrolleri tamam işleri getir</label>
      <a class="btn sm" href="#/hakedis/hazirlik">Hazırlık ve eksik kontrolüne dön</a>
    </div>
    <button class="btn block" data-ready-select hidden>Listelenen hazır işleri seç</button>
    <div data-rows></div>
    <div data-total></div>
    <p class="small muted">Fiyatsız mutabakat fiyat veya KDV gerektirmez; müşteri, tarih ve miktar doğrulanır. Hakediş ya da cari kayıt oluşturmaz.</p>
    <p data-hakedis-error role="alert" hidden></p>
    <div class="actionbar hakedis-actions"><button class="btn" data-unpriced disabled>Fiyatsız Mutabakat PDF</button><button class="btn primary" data-create disabled>Hakediş Oluştur</button></div><p data-unpriced-result role="status" style="overflow-wrap:anywhere"></p>`;

  const rowsEl = qs("[data-rows]", root);
  let exportingUnpriced=false;
  qs('[data-unpriced]',root).onclick=async()=>{
    if(exportingUnpriced)return;
    const val=collectForm(root),items=structuredClone([...selected.values()].map(i=>({...i,vehicle_id:listedWorkSources.get(i.work_record_id)?.vehicle_id||null,work_text:listedWorkSources.get(i.work_record_id)?.work_text}))),version=fetchVersion,button=qs('[data-unpriced]',root),result=qs('[data-unpriced-result]',root);
    const scopeKey=v=>JSON.stringify([v.customer_id,v.site_id||'',v.date_from,v.date_to]),selectedKey=JSON.stringify([...selected.keys()].sort());
    exportingUnpriced=true;button.disabled=true;result.textContent='Fiyatsız mutabakat hazırlanıyor…';
    try{const {exportUnpricedReconciliation}=await import('./unpriced-reconciliation.js');const made=await exportUnpricedReconciliation({db,selection:val,items,isCurrent:()=>root.isConnected&&version===fetchVersion&&listedScope===scopeKey(val)&&JSON.stringify([...selected.keys()].sort())===selectedKey&&scopeKey(collectForm(root))===scopeKey(val)});if(root.isConnected)result.textContent=`${made.customer} · ${made.site} · ${made.count} iş için fiyatsız mutabakat hazırlandı. Dosya: ${made.filename}`;}
    catch(e){if(root.isConnected){result.textContent=e.message;toast(e.message,'err');}}
    finally{exportingUnpriced=false;if(root.isConnected)button.disabled=creating||!selected.size;}
  };
  const invalidate = () => {
      fetchVersion++;
      const status=qs('[data-unpriced-result]',root);if(status)status.textContent='';
      selected.clear();
      listedWorkSources.clear();listedScope=null;
      rowsEl.innerHTML = "";
      qs("[data-total]", root).innerHTML = "";
      qs("[data-hakedis-error]", root).hidden = true;
      qs("[data-create]", root).disabled = true;
      qs('[data-unpriced]',root).disabled=true;
      qs('[data-ready-select]',root).hidden=true;
  };
  for (const key of ["customer_id", "site_id", "date_from", "date_to"]) {
    qs("[name=" + key + "]", root).addEventListener("change", invalidate);
    qs("[name=" + key + "]", root).addEventListener("input", invalidate);
  }
  qs('[data-ready-only]',root).onchange=invalidate;
  qs('[data-ready-select]',root).onclick=()=>{for(const c of qsa('[data-chk]',rowsEl))c.checked=true;rowsEl.dispatchEvent(new Event('change',{bubbles:true}));};
  qs("[data-fetch]", root).addEventListener("click", async () => {
    const version=++fetchVersion;
    const status=qs('[data-unpriced-result]',root);if(status)status.textContent='';
    qs('[data-unpriced]',root).disabled=true;
    selected.clear();
    listedWorkSources.clear();listedScope=null;
    rowsEl.innerHTML='';qs('[data-ready-select]',root).hidden=true;
    qs("[data-create]", root).disabled = true;
    qs("[data-total]", root).innerHTML = "";
    const val = collectForm(root);
    if (!val.customer_id) {
      toast("Müşteri seçin", "err");
      return;
    }
    if(!validDate(val.date_from)||!validDate(val.date_to)||val.date_from>val.date_to){toast('Geçerli başlangıç ve bitiş tarihi seçin','err');return;}
    try {
    data=await db.dumpAll();
    if(version!==fetchVersion||!root.isConnected)return;
    works=data.work_records||[];pricebook=(data.price_book||[]).filter(isActive);allHak=data.hakedis||[];vehicles=(data.vehicles||[]).filter(isActive);
    inActiveHak.clear();for(const h of allHak.filter(h=>isActive(h)&&h.status!=='İptal'))for(const item of h.items||[])inActiveHak.add(item.work_record_id);
    const readyOnly=qs('[data-ready-only]',root).checked;
    const readyIds=readyOnly?new Set(hakedisPreparation(data,{customer_id:val.customer_id,site_id:val.site_id||'',from:val.date_from,to:val.date_to,today}).ready.map(r=>r.work.id)):null;
    const list = works
      .filter(
        (w) =>
          isActive(w) &&
          w.customer_id === val.customer_id &&
          (!val.site_id || w.site_id === val.site_id) &&
          w.date >= val.date_from &&
          w.date <= val.date_to &&
          !inActiveHak.has(w.id) && (!readyIds || readyIds.has(w.id)),
      )
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    listedWorkSources=new Map(list.map(w=>[w.id,structuredClone(w)]));
    listedScope=JSON.stringify([val.customer_id,val.site_id||'',val.date_from,val.date_to]);
    if (!list.length) {
      rowsEl.innerHTML = emptyState(
        "⚒",
        readyOnly ? "Bu filtrede hazırlık kontrolleri tamam iş yok; eksikleri hazırlık ekranında inceleyin" : "Bu filtrede hakedişe girmemiş iş yok",
      );
      return;
    }
    rowsEl.innerHTML =
      `<div class="section-title">${list.length} iş — seç ve fiyatı kontrol et</div>` +
      list
        .map((w) => {
          const price = w.price_snapshot
            ? {
                ...w.price_snapshot,
                price: w.price_snapshot.unit_price,
                price_source: "Snapshot",
              }
            : resolvePriceSafe(pricebook,priceVehicleContext(w,vehicles.find(v=>v.id===w.vehicle_id)));
          const isCrane = price && price.formula === "CRANE_FIRST_HOUR";
          return `<div class="card" style="padding:10px">
        <div class="row">
          <input type="checkbox" data-chk="${w.id}" style="width:24px;height:24px;flex:none" ${price ? "" : ""}>
          <div class="grow">
            <div class="strong small">${trDate(w.date)} · ${esc(w.work_type || w.work_text || "İş")} · ${fmtNum(w.quantity)} ${esc(w.unit || "")}</div>
            <div class="tiny muted">${esc(names.vehicles[w.vehicle_id] || "—")} · ${esc(names.sites[w.site_id] || names.customers[w.customer_id] || "")}</div>
          </div>
          <div style="width:96px">
            ${isCrane ? '<span class="badge accent">vinç</span>' : `<input type="number" data-price="${w.id}" value="${price ? price.price : ""}" placeholder="₺" step="any" style="width:100%;min-height:40px;background:var(--bg2);border:1.5px solid var(--border);border-radius:10px;color:var(--text);padding:6px 8px;text-align:right">`}
          </div>
        </div>
        <label class="field small">Fiyatın KDV oranı (%)<input type="number" data-rate="${w.id}" min="0" max="100" step="any" value="${kdvRateOf(price?.kdv_rate)??''}" placeholder="Oran bilinmiyorsa boş"></label>
        <p class="tiny muted">${price ? typeof price.kdv_included!=='boolean' ? 'KDV fiyat temeli kayıtlı değil; kontrol edin.' : price.kdv_included ? 'Birim fiyat KDV dahil tarifedir.' : 'Birim fiyat KDV hariç tarifedir.' : 'Elle girilen birim fiyat KDV hariç ana paradır.'}</p>
        ${price ? "" : (() => { const dec = priceDecision(pricebook,priceVehicleContext(w,vehicles.find(v=>v.id===w.vehicle_id)));
          return dec.ambiguous ? `<div class="tiny" style="color:var(--warn);margin-top:5px" data-amb="${w.id}">⚠ Birden çok fiyat kuralı uyuyor — seçin ya da el ile girin:</div><div class="row" style="gap:4px;flex-wrap:wrap;margin-top:4px">${dec.candidates.map((c) => `<button type="button" class="chip" data-pickprice="${w.id}" data-v="${c.price}" data-kdv="${c.kdv_rate}" data-inc="${c.kdv_included ? 1 : 0}">${esc(candidateLabel(c))}</button>`).join("")}</div>` : '<div class="tiny" style="color:var(--warn);margin-top:5px">⚠ Fiyat bulunamadı — el ile girin</div>'; })()}
        <p class="small" data-hakedis-row-error="${esc(w.id)}" role="alert" hidden></p>
      </div>`;
        })
        .join("");
    const upd = () => {
      selected = new Map();
      let incomplete = 0;
      for (const chk of qsa("[data-chk]", rowsEl)) {
        const errorBox = qs(`[data-hakedis-row-error="${chk.dataset.chk}"]`, rowsEl);
        errorBox.hidden = true;
        qs(`[data-price="${chk.dataset.chk}"]`, rowsEl)?.removeAttribute('aria-invalid');
        if (!chk.checked) continue;
        const w = list.find((x) => x.id === chk.dataset.chk);
        const price = w.price_snapshot
          ? {
              ...w.price_snapshot,
              price: w.price_snapshot.unit_price,
              price_source: "Snapshot",
            }
          : resolvePriceSafe(pricebook,priceVehicleContext(w,vehicles.find(v=>v.id===w.vehicle_id)));
        const manual = qs(`[data-price="${w.id}"]`, rowsEl),rateInput=qs(`[data-rate="${w.id}"]`,rowsEl);
        selected.set(w.id, {
          work_record_id: w.id,
          source_price_snapshot: structuredClone(w.price_snapshot ?? null),
          date: w.date,
          customer_id: w.customer_id,
          site_id: w.site_id,
          material: w.material || "",
          site_name: names.sites[w.site_id] || "",
          vehicle_name: names.vehicles[w.vehicle_id] || "",
          work_type: w.work_type,
          quantity: hakedisNumber(w.quantity),
          unit: w.unit,
          unit_price: manual ? hakedisNumber(manual.value) : null,
          kdv_rate: rateInput ? kdvRateOf(rateInput.value) : price ? kdvRateOf(price.kdv_rate) : manual?.dataset.kdv ? kdvRateOf(manual.dataset.kdv) : null,
          formula:
            price && price.formula === "CRANE_FIRST_HOUR"
              ? "CRANE_FIRST_HOUR"
              : null,
          first_hour_price: price?.first_hour_price ?? crane.first,
          next_hour_price: price?.next_hour_price ?? crane.next,
          kdv_included: price ? price.kdv_included || false : manual?.dataset.inc === "1",
          price_source:
            !price && manual?.dataset.picked && Number(manual.value) === Number(manual.dataset.picked)
              ? "Fiyat listesi (kullanıcı seçti)"
              : manual && Number(manual.value) !== Number(price?.price)
              ? "Manuel"
              : price?.price_source || "Manuel",
        });
        let policyIssue=null;
        try{selected.set(w.id,claimVatItem(selected.get(w.id),qs('[data-claim-vat]',root).checked));}catch(e){policyIssue=e.message;}
        const issues = [...(policyIssue?[policyIssue]:[]),...hakedisItemIssues(selected.get(w.id))];
        if (issues.length) {
          incomplete++;
          errorBox.textContent = issues.join(' ');
          errorBox.hidden = false;
          manual?.setAttribute('aria-invalid', 'true');
        }
      }
      const tot = !incomplete && selected.size ? calcHakedisTotals([...selected.values()], crane) : null;
      qs("[data-total]", root).innerHTML = incomplete
        ? notice('warn', `${selected.size} iş seçili; ${incomplete} işin fiyat / miktar / KDV bilgisi tamamlanmalı. Eksik işler 0 TL sayılmaz; toplam henüz hesaplanmadı.`)
        : tot
        ? `<div class="card">${kv("Kalem", String(selected.size))}${kv("Ara Toplam", fmtTL(tot.subtotal) + " ₺")}${kv("KDV", fmtTL(tot.kdv) + " ₺")}${kv("GENEL TOPLAM", fmtTL(tot.grand) + " ₺")}</div>`
        : "";
      qs('[data-unpriced]',root).disabled=creating||exportingUnpriced||!selected.size;
      qs("[data-create]", root).disabled = creating || !selected.size || !!incomplete;
    };
    qs('[data-claim-vat]',root).onchange=upd;
    rowsEl.onchange = upd;
    rowsEl.oninput = upd;
    rowsEl.onclick = (ev) => {
      const b = ev.target.closest("[data-pickprice]");
      if (!b) return;
      const inp = qs(`[data-price="${b.dataset.pickprice}"]`, rowsEl);
      if (!inp) return;
      inp.value = b.dataset.v; const rate=qs(`[data-rate="${b.dataset.pickprice}"]`,rowsEl);if(rate)rate.value=b.dataset.kdv; inp.dataset.kdv = b.dataset.kdv; inp.dataset.inc = b.dataset.inc; inp.dataset.picked = b.dataset.v;
      for (const x of qsa(`[data-pickprice="${b.dataset.pickprice}"]`, rowsEl)) x.classList.toggle("on", x === b);
      const chk = qs(`[data-chk="${b.dataset.pickprice}"]`, rowsEl); if (chk) chk.checked = true;
      upd();
    };
    qs('[data-ready-select]',root).hidden=!readyOnly;
    }catch(e){if(version===fetchVersion&&root.isConnected)rowsEl.innerHTML=notice('warn',e.message||'İşler okunamadı. Tekrar deneyin.');}
  });

  qs("[data-create]", root).addEventListener("click", async () => {
    if (creating) return;
    const errorBox = qs('[data-hakedis-error]', root);
    errorBox.hidden = true;
    let items;
    try { items=[...selected.values()].map(item=>claimVatItem(item,qs('[data-claim-vat]',root).checked));assertHakedisItems(items); }
    catch (e) { errorBox.textContent = e.message; errorBox.hidden = false; return; }
    const val = collectForm(root);
    creating = true;
    const locked=qsa('input,select,button',root).filter(el=>!el.disabled);for(const el of locked)el.disabled=true;
    qs('[data-create]', root).disabled = true;
    try {
    const ok = await confirmDialog(
      "Hakediş oluşturulsun mu?",
      `${items.length} kalem · ana para ${fmtTL(calcHakedisTotals(items,crane).subtotal)} ₺ + KDV ${fmtTL(calcHakedisTotals(items,crane).kdv)} ₺. Toplam snapshot alınır; cariye yazma kesinleştirme sonraki adımdır.`,
      "Oluştur",
    );
    if (!ok || !root.isConnected) return;
    if(qs('[data-ready-only]',root).checked){
      const latest=await db.dumpAll();
      const readyNow=new Set(hakedisPreparation(latest,{customer_id:val.customer_id,site_id:val.site_id||'',from:val.date_from,to:val.date_to,today}).ready.map(r=>r.work.id));
      if(items.some(item=>!readyNow.has(item.work_record_id)))throw Error('Hazırlık durumu değişti. İşleri yeniden getirip eksikleri kontrol edin; hakediş oluşturulmadı.');
    }
    const tot = calcHakedisTotals(items, crane);
    const no = await db.nextSeq("hakedis");
    if (!root.isConnected) return;
    const created = await db.saveNew(
      "hakedis",
      {
        hakedis_no: no,
        customer_id: val.customer_id,
        site_id: val.site_id || null,
        date_from: val.date_from,
        date_to: val.date_to,
        created_date: today,
        status: "Taslak",
        items: tot.lines,
        subtotal: tot.subtotal,
        kdv_total: tot.kdv,
        grand_total: tot.grand,
      },
      "Hakediş taslak",
    );
    if (root.isConnected) {
      toast("Hakediş #" + String(no).padStart(6, "0"), "ok");
      go("#/hakedis/" + created.id);
    }
    } catch (e) {
      if (root.isConnected) { errorBox.textContent = e.message || 'Hakediş oluşturulamadı'; errorBox.hidden = false; }
    } finally {
      creating = false;
      for(const el of locked)if(el.isConnected)el.disabled=false;
      if (root.isConnected) qs('[data-create]', root).disabled = !selected.size || [...selected.values()].some(item => hakedisItemIssues(item).length);
    }
  });
  if(ctx.query?.ready_only==='1'&&ctx.query?.customer_id)qs('[data-fetch]',root).click();
}

async function hakedisDetail(ctx, id) {
  const { root, db, names } = ctx;
  const h = await db.get("hakedis", id);
  if (!h) {
    root.innerHTML = appbar("Hakediş") + emptyState("📑", "Yok");
    return;
  }
  const finalized = h.status === "Kesinleşti";
  const [archive, movements] = finalized
    ? await Promise.all([db.get('attachments', claimPdfId(id)), db.getAll('cari_movements')])
    : [null, []];
  const original = isClaimPdf(archive) ? archive : null;
  const corrections = claimCorrections({cari_movements:movements}, id);
  const sourceReview = !finalized && h.status !== "İptal" ? hakedisSourcePriceReview(h, await db.getAll("work_records")) : null;
  root.innerHTML =
    appbar(
      "Hakediş #" + String(h.hakedis_no).padStart(6, "0"),
      `${trDate(h.date_from)} – ${trDate(h.date_to)}`,
      { right: statusBadge(h.status) },
    ) +
    `
    <div style="height:10px"></div>
    ${sourceReview?.legacyCount ? notice("warn", `${sourceReview.legacyCount} kalemin eski taslağında kaynak fiyat geçmişi doğrulanamıyor. Kesinleştirmede bu taslağın kaydedilmiş fiyatları ve ${fmtTL(h.grand_total)} ₺ toplamı kullanılacak; güncel fiyatlar otomatik uygulanmaz.`) : ""}
    ${sourceReview?.priceDifferenceCount ? notice("info", `${sourceReview.priceDifferenceCount} kalemin kaydedilmiş hakediş fiyatı güncel iş fiyatından farklı veya karşılaştırılamıyor. Bu bilinçli manuel fiyat olabilir; kesinleştirmeden önce kaydedilmiş kalemleri kontrol edin.`) : ""}
    ${sourceReview?.sourceChangedCount ? notice("warn", "Bu yeni taslağın kaynak fiyatı sonradan değişmiş. Kesinleştirme durdurulur; taslağı iptal edip güncel işleri yeniden seçin. Kaydedilmiş fiyatlar otomatik değiştirilmez.") : ""}
    <div class="card">
      ${kv("Müşteri", names.customers[h.customer_id] || "—")}
      ${h.site_id ? kv("Şantiye", names.sites[h.site_id]) : ""}
      ${kv("Kalem", String((h.items || []).length))}
      ${kv("Oluşturma", trDate(h.created_date))}
      <p class="small">${Number(h.kdv_total)>0?'Kayıtlı KDV bu hakediş kesinleştirilince cariye eklenir.':'Bu hakedişte KDV eklenmedi.'}</p>
    </div>
    <div class="section-title">Müşteri özeti</div>
    ${(h.items || [])
      .map((it) =>
        li({
          t1: esc(
            [it.site_name, it.work_type, it.material]
              .filter(Boolean)
              .join(" · "),
          ),
          t2: `${fmtNum(it.quantity)} ${esc(it.unit)} · ${it.formula ? "vinç tarifesi" : fmtTL(it.unit_price)+" TL / "+esc(it.unit)}${it.kdv_included ? " (KDV dahil tarife)" : " (KDV hariç tarife)"}`,
          end: `<span class="amt">${it.amount==null?"Kontrol gerekli":fmtTL(it.amount)+" TL"} <small>KDV hariç</small></span>`,
        }),
      )
      .join("")}
    <details><summary>İç detay · kaynak işler (snapshot)</summary>
    ${(h.items || []).map((it) => li({ ic: it.unit === "Sefer" ? "🚛" : "🚜", t1: `${trDate(it.date)} · ${esc(it.work_type || "")}`, t2: `${esc(it.vehicle_name || "")} · ${fmtNum(it.quantity)} ${esc(it.unit || "")} × ${it.formula === "CRANE_FIRST_HOUR" ? "vinç tarifesi" : fmtTL(it.unit_price) + " ₺"}`, end: `<span class="amt nowrap">${fmtTL(it.amount)} ₺ (hariç)</span>` })).join("")}
    </details><div class="card">
      ${kv("Ara Toplam", fmtTL(h.subtotal) + " ₺")}
      ${kv("KDV", fmtTL(h.kdv_total) + " ₺")}
      ${kv("GENEL TOPLAM", fmtTL(h.grand_total) + " ₺")}
    </div>
    ${corrections.length ? `<section aria-label="Hakediş düzeltmeleri"><div class="section-title">Hakediş düzeltmeleri</div>${claimCorrectionHistory(corrections)}</section>` : ''}
    ${finalized && !original ? '<p class="small muted">Arşivde özgün PDF yok. Elinizdeki eski veya imzalı nüshayı bu hakedişe ekleyebilirsiniz.</p>' : ''}
    <p data-hakedis-final-error role="alert" hidden></p>
    <div class="actionbar hakedis-actions">
      <button class="btn" data-pdf>${original ? 'Arşivdeki PDF' : finalized ? 'PDF’yi yeniden üret' : 'Fiyatlı PDF'}</button><button class="btn" data-unpriced>Fiyatsız Mutabakat</button>
      ${finalized ? '<button class="btn primary" data-claim-adjust>Düzeltme oluştur</button>' : ''}
      ${finalized && !original ? '<button class="btn" data-archive-picker>Özgün PDF ekle</button><input type="file" accept="application/pdf" data-archive-file hidden>' : ''}
      ${!finalized && h.status !== "İptal" ? '<button class="btn ok" data-final>Son kontrol</button><button class="btn danger" data-iptal>İptal</button>' : ""}
    </div>`;
  const showError = e => {
    const box = qs('[data-hakedis-final-error]', root);
    if (!box) return;
    box.textContent = e.message || 'Hakediş işlemi tamamlanamadı.';
    box.hidden = false;
  };
  qs("[data-pdf]", root).addEventListener("click", async () => {
    if (original) {downloadOriginalClaimPdf(original); return;}
    try {
      const pdf = await import("./pdf.js");
      const d=await db.dumpAll(),{customerLedgerMovements,customerBalances}=await import('./collect-core.js');
      const collected=-customerLedgerMovements(d,h.customer_id).filter(m=>m.type==='Tahsilat').reduce((sum,m)=>sum+Number(m.amount),0);
      await pdf.hakedisPdf(h, names,{data:d,account:{collected,balance:customerBalances(d).bal[h.customer_id]||0}});
    } catch (e) { showError(e); }
  });
  const picker = qs('[data-archive-picker]', root);
  if (picker) {
    const input = qs('[data-archive-file]', root);
    picker.onclick = () => input.click();
    input.onchange = async () => {
      const file = input.files[0];
      input.value = '';
      if (!file || !await confirmDialog('Özgün PDF arşivlensin mi?', 'Bu hakedişe ait eski veya imzalı PDF’yi seçtiğinizi onaylayın. Dosya arşivde aynı içerikle saklanır.', 'PDF’yi arşivle')) return;
      if (!root.contains(picker)) return;
      picker.disabled = true;
      try {await db.archiveOriginalHakedisPdf(id, file); if (root.contains(picker)) ctx.reload();}
      catch (e) {showError(e);}
      finally {picker.disabled = false;}
    };
  }
  const adjust = qs('[data-claim-adjust]', root);
  if (adjust) adjust.onclick = () => openClaimCorrection(ctx, id, adjust).catch(showError);
  for (const button of qsa('[data-correction-pdf]', root)) {
    button.onclick = () => downloadClaimCorrection(corrections.find(row => row.id === button.dataset.correctionPdf)).catch(showError);
  }
  let exportingUnpriced=false;
  qs('[data-unpriced]',root).onclick=async()=>{
    if(exportingUnpriced)return;exportingUnpriced=true;const button=qs('[data-unpriced]',root);button.disabled=true;
    try{const {exportUnpricedReconciliation}=await import('./unpriced-reconciliation.js');await exportUnpricedReconciliation({db,selection:h,items:h.items||[],claimId:h.id,expectedClaim:h,isCurrent:()=>root.isConnected});}
    catch(e){if(root.isConnected)toast(e.message,'err');}
    finally{exportingUnpriced=false;if(root.isConnected)button.disabled=false;}
  };
  const fin = qs("[data-final]", root);
  if (fin) fin.onclick = async () => {
    if (fin.disabled) return;
    fin.disabled = true;
    try {await openClaimFinalReview(ctx, id, fin);}
    catch (e) {
      // Incomplete legacy drafts fail before the confirmation sheet can open.
      showError(e.code === 'HAKEDIS_INCOMPLETE' ? new Error('Hiçbir kayıt kesinleştirilmedi. ' + e.message) : e);
    }
    finally {fin.disabled = false;}
  };
  const ipt = qs("[data-iptal]", root);
  if (ipt)
    ipt.addEventListener("click", async () => {
      const reason = await promptDialog("Hakediş iptali", "İptal nedeni");
      if (!reason) return;
      await db.saveExisting("hakedis", h, { status: "İptal" }, reason);
      toast("İptal edildi", "ok");
      ctx.reload();
    });
}

// ============ CARİ ============
function cariMoneyHTML(m, summary = false) {
  const amount = value => value == null ? '<span class="cari-money-unknown">Kontrol gerekli</span>' : `${fmtTL(value)} ₺`;
  return `<div class="cari-money" data-cari-money>
    <p class="cari-money-caption">${summary ? 'Alacağı olan müşteriler' : 'İş + hakediş'} · tahsilat öncesi</p>
    <div class="cari-money-parts">
      <div><span>Ana para</span><strong data-cari-net>${amount(m.net)}</strong></div>
      <div><span>İstenirse KDV (hakedişte)</span><strong data-cari-vat>${amount(m.tax)}</strong></div>
    </div>
    <div class="cari-money-line"><span>KDV seçilirse toplam</span><b data-cari-gross>${amount(m.gross)}</b></div>
    ${m.receipts ? `<div class="cari-money-line"><span>Tahsilat</span><b data-cari-receipts>${fmtTL(m.receipts)} ₺</b></div>` : ''}
    ${m.adjustments ? `<div class="cari-money-line"><span>Devir / düzeltme</span><b>${m.adjustments > 0 ? '+' : ''}${fmtTL(m.adjustments)} ₺</b></div>` : ''}
    <div class="cari-money-balance"><span>Kayıtlı bakiye</span><strong data-cari-balance>${!summary && m.balance > 0 ? '+' : ''}${fmtTL(m.balance)} ₺</strong></div>
    ${m.unpostedTax ? `<p class="cari-money-note">İşlerin ${fmtTL(m.unpostedTax)} ₺ KDV’si bakiyeye dahil değil. Yalnız hakedişte ayrıca seçilip kesinleştirilince eklenir.</p>` : ''}
    ${m.issues.length ? `<p class="cari-money-note warn">${m.issues.length} kayıtta ana para / KDV ayrımı kontrol edilmeli. Eksik bilgiye oran varsayılmadı; kayıtlı bakiye korundu.</p>` : ''}
  </div>`;
}

async function cari(ctx) {
  const sub = ctx.parts[1];
  const { root, db, names } = ctx;
  if (sub) return cariDetail(ctx, sub);
  const d = await db.dumpAll();
  const customers = (d.customers || []).filter((c) => isActive(c) && !c.internal);
  const { unpricedGroups } = await import("./collect-core.js");
  const { customerVatBreakdowns, receivableVatSummary } = await import("./vat-contract.js");
  const { customerFuelLedger, fuelRulesOf } = await import("./assistant-rules.js");
  const money = customerVatBreakdowns(d), total = receivableVatSummary(money);
  const rows = customers.map((c) => {
    const fuel = fuelRulesOf(c).length ? customerFuelLedger(d, c.id) : null;
    const np = unpricedGroups(d, c.id).reduce((n, g) => n + g.works.length, 0);
    const m = money.get(c.id);
    return { c, b:m.balance, u:m.unbilled, m, fuel, np };
  }).sort((a, b) => b.b - a.b || (b.fuel?.balance || 0) - (a.fuel?.balance || 0) || b.np - a.np || a.c.name.localeCompare(b.c.name, "tr"));
  root.innerHTML =
    appbar("Cari", "Müşteri bakiyeleri") +
    `
    <div style="height:10px"></div>
    <div class="card tap" data-go="#/nakit" style="border-left:4px solid var(--accent)"><div class="row between"><span><b>📈 Nakit tahmini</b><br><span class="tiny muted">Önümüzdeki 5 hafta giriş / çıkış — param yetecek mi?</span></span><span class="muted">›</span></div></div>
    <div class="card tap" data-go="#/tahsilat" data-cari-total><div class="row between"><h2 class="cari-card-title">Toplam alacak</h2><span aria-hidden="true">›</span></div>
      ${cariMoneyHTML(total, true)}
      <div class="muted tiny">Bakiye = hakedişler + hakedişe girmemiş fiyatlı işler − tahsilatlar. Gün gün takip ve hatırlatma için dokunun.</div></div>
    <div data-list></div>`;
  qs("[data-list]", root).innerHTML = rows.length
    ? rows
        .map(({ c, u, m, fuel, np }) => `<a class="card cari-customer-card" href="#/cari/${esc(encodeURIComponent(c.id))}" data-cari-customer="${esc(c.id)}">
          <div class="cari-customer-head"><h2 class="cari-card-title">${esc(customerLabel(c, customers))}</h2><span aria-hidden="true">›</span></div>
          ${cariMoneyHTML(m)}
          <p class="cari-money-note">${esc([u > 0 ? `${fmtTL(u)} ₺ hakedişe girmemiş iş` : "", fuel && fuel.balance ? `⛽ ${fuel.balance > 0 ? fuel.balance + " L mazot alacağı" : -fuel.balance + " L fazla mazot alındı"}` : "", np ? `⚠ ${np} iş fiyatsız (bakiyeye girmedi)` : ""].filter(Boolean).join(" · "))}</p>
        </a>`)
        .join("")
    : emptyState("🏢", "Müşteri yok");
}

async function cariDetail(ctx, cid) {
  const { root, db, names } = ctx;
  const c = await db.get("customers", cid);
  const { customerLedgerMovements, unpricedGroups } = await import("./collect-core.js");
  const dAll = await db.dumpAll();
  const groups = unpricedGroups(dAll, cid);
  const completionDefaults = groups.map(group => priceCompletionDefaults(dAll, cid, group));
  const { customerFuelLedger, fuelRulesOf } = await import("./assistant-rules.js");
  const fuel = c && fuelRulesOf(c).length ? customerFuelLedger(dAll, cid) : null;
  const { fuelPrice } = await import("./finance-chart.js");
  const lp = fuel ? fuelPrice(dAll, todayStr(), await db.metaGet("fuel_ref_price")) : null;
  const movements = customerLedgerMovements(dAll, cid)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const hak = movements
    .filter((m) => m.type === "Hakedis" || m.type === "Is")
    .reduce((s, m) => s + (Number(m.amount) || 0), 0);
  const tah = -movements
    .filter((m) => m.type === "Tahsilat")
    .reduce((s, m) => s + (Number(m.amount) || 0), 0);
  const balance = Math.round(movements.reduce((s, m) => s + (Number(m.amount) || 0), 0) * 100) / 100;
  const { customerVatBreakdowns } = await import("./vat-contract.js");
  const money = customerVatBreakdowns(dAll).get(cid);
  root.innerHTML =
    appbar(c ? customerLabel(c, dAll.customers || []) : "Cari", "Müşteri cari kartı") +
    `
    ${money ? `<section class="card" data-cari-detail-money>${cariMoneyHTML(money)}</section>` : `<div class="statgrid" style="grid-template-columns:repeat(3,1fr);margin-top:10px">
      ${stat(fmtTL(hak), "İş + Hakediş ₺", "accent")}
      ${stat(fmtTL(tah), "Tahsilat ₺", "ok")}
      ${stat((balance > 0 ? "+" : "") + fmtTL(balance), "Bakiye ₺", balance > 0 ? "warn" : "")}
    </div>`}
    ${fuel ? `<div class="card tap" data-go="#/musteriler/${esc(cid)}"><div class="row between"><span>⛽ <b>Mazot hesabı</b> (ücreti mazotla ödüyor)</span><span class="strong">${fuel.balance > 0 ? fuel.balance + " L alacak" : fuel.balance < 0 ? -fuel.balance + " L fazla" : "kapalı"}</span></div><div class="tiny muted">${fuel.earned} L hak edildi · ${fuel.received} L alındı${lp && fuel.balance > 0 ? ` · ≈ ${fmtTL(fuel.balance * lp)} ₺ değerinde` : ""}. Mazotla ödenen işler TL bakiyeye 0 yazar; alacak litre olarak izlenir.</div></div>` : ""}
    ${groups.length ? `<div class="section-title">⚠ Fiyatı girilmemiş işler (${groups.reduce((n, g) => n + g.works.length, 0)}) — bakiyeye girmedi</div>
    <div class="card"><div class="tiny muted" style="margin-bottom:6px">Birim fiyatı, KDV oranını ve dahil / hariç temelini kontrol edin. Onayladığınız aynı fiyat bu ekrandaki gruba ve seçerseniz gelecekteki fiyat kuralına birlikte yazılır. Eksik bilgi 0 sayılmaz; bedelsiz iş için açıkça 0 girin. Bir kayıt değişmişse hiçbirine fiyat yazılmaz.</div>
      ${groups.map((g, i) => { const defaults = completionDefaults[i]; return `<div style="margin:10px 0" data-price-completion="${i}"><div class="small"><b>${esc(g.work_type)}</b> · ${g.works.length} iş · ${g.qty} ${esc(String(g.unit).toLocaleLowerCase("tr-TR"))}</div>
        <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px"><label class="small">Birim fiyat (₺)<input type="number" step="any" min="0" data-gp="${i}" aria-label="${esc(g.work_type)} birim fiyat" placeholder="₺ / ${esc(String(g.unit).toLocaleLowerCase("tr-TR") || "birim")}" style="width:110px"></label>
        <label class="small">KDV %<input type="number" step="any" min="0" max="100" data-gvat="${i}" aria-label="${esc(g.work_type)} KDV oranı" value="${defaults.kdv_rate ?? ""}" style="width:80px"></label>
        <label class="small">Fiyat temeli<select data-ginc="${i}" aria-label="${esc(g.work_type)} KDV temeli"><option value="" ${defaults.kdv_included == null ? "selected" : ""}>Seçin</option><option value="0" ${defaults.kdv_included === false ? "selected" : ""}>KDV hariç</option><option value="1" ${defaults.kdv_included === true ? "selected" : ""}>KDV dahil</option></select></label>
        <button class="btn sm primary" data-gapply="${i}">Kontrol et / Uygula</button></div>
        ${defaults.ambiguous ? '<p class="tiny muted">Aynı kapsamda birden çok fiyat kuralı var. KDV bilgisini seçin; fiyat listesini düzeltin veya aşağıdaki listeye kayıt seçimini kapatın.</p>' : `<p class="tiny muted">${defaults.expected_rule ? "KDV önerisi mevcut fiyat kuralından alındı; onaylamadan kontrol edin." : "KDV %20 hariç yalnız başlangıç önerisidir; anlaşmanıza göre değiştirin."}${defaults.bounded ? ` Mevcut kuralın geçerliliği: ${esc(defaults.expected_rule.valid_from ? trDate(defaults.expected_rule.valid_from) : "başlangıç")} – ${esc(defaults.expected_rule.valid_to ? trDate(defaults.expected_rule.valid_to) : "bitiş yok")}. Tarih sınırlı kural bu ekranda değiştirilmez. Yalnız bu işleri tamamlamak için aşağıdaki listeye kayıt seçimini kapatın.` : ""}</p>`}
        <p data-gerror="${i}" role="alert" hidden></p></div>`; }).join("")}
      <label class="history-check small"><input type="checkbox" data-gsave checked> Fiyat listesine de kaydet (bu müşteri + iş türü)</label></div>` : ""}
    <div class="section-title">Hareketler</div>
    ${movements.length ? `<div class="timeline">${movements.map((m) => {
      const route = m.type === "Is" ? "#/isler/" : m.claim_correction ? "#/hakedis/" : "";
      return `<div class="ti ${route ? "tap" : ""}" ${route ? `data-go="${route}${encodeURIComponent(m.ref_id)}"` : ""}><div class="small strong">${trDate(m.date)} · ${esc({ Is: "İş", Hakedis: "Hakediş", Duzeltme: "Düzeltme" }[m.type] || m.type)} · ${m.amount > 0 ? "+" : ""}${fmtTL(m.amount)} ₺</div><div class="tiny muted">${esc(m.note || m.reason || "")}${m.type === "Is" ? " · hakedişe girmedi" : m.ref_id ? " · kaynak: " + esc(String(m.ref_id).slice(0, 8)) : ""}</div></div>`;
    }).join("")}</div>` : emptyState("🏦", "Hareket yok")}
    <div class="section-title">Ekstre Gönder</div>
    <div class="card">
      <div class="field"><label>Dönem</label><select data-stper><option value="all">Tüm hareketler</option><option value="month">Bu ay</option><option value="q">Son 3 ay</option></select></div>
      <div data-stpreview aria-live="polite"></div>
      <div class="row" style="gap:8px"><button class="btn primary grow" data-stwa>📤 WhatsApp / Paylaş</button><button class="btn grow" data-stcsv>📊 Excel (CSV)</button></div>
      <div class="muted tiny" style="margin-top:6px">Müşteriye giden metinde iç notlar ve düzeltme nedenleri yer almaz.</div>
    </div>
    <div class="actionbar"><button class="btn" data-go="#/tahsilat/${esc(cid)}">💰 Tahsilat / hatırlat</button><button class="btn primary" data-duzelt>± Manuel Düzeltme</button></div>`;
  let priceCompleting = false;
  for (const b of root.querySelectorAll("[data-gapply]"))
    b.addEventListener("click", async () => {
      if (priceCompleting) return;
      const index = Number(b.dataset.gapply), g = groups[index];
      const errorBox = qs(`[data-gerror="${index}"]`, root);
      const basis = qs(`[data-ginc="${index}"]`, root).value;
      const command = { customer_id: cid, group_key: g.key,
        price: qs(`[data-gp="${index}"]`, root).value, kdv_rate: qs(`[data-gvat="${index}"]`, root).value,
        kdv_included: basis === "1" ? true : basis === "0" ? false : null,
        save_rule: !!qs("[data-gsave]", root)?.checked,
        expected_works: structuredClone(g.works), expected_rule: structuredClone(completionDefaults[index].expected_rule) };
      errorBox.hidden = true;
      priceCompleting = true;
      const controls = [...root.querySelectorAll("[data-gp], [data-gvat], [data-ginc], [data-gapply], [data-gsave]")].filter(control => !control.disabled);
      controls.forEach(control => { control.disabled = true; });
      try {
        const plan = preparePriceCompletion(dAll, command);
        const ok = await confirmDialog("Eksik fiyatlar tamamlansın mı?", `${plan.count} iş · ${fmtTL(plan.rule.price)} ₺ / ${g.unit} · KDV %${plan.rule.kdv_rate} ${plan.rule.kdv_included ? "dahil" : "hariç"} · girilen temelde toplam ${fmtTL(plan.amount)} ₺. ${command.save_rule ? "Aynı birim fiyat ve KDV temeli gelecekteki fiyat kuralına da yazılacak." : "Fiyat listesi değişmeyecek."}${plan.rule.price === 0 ? " Bu işler açıkça bedelsiz (0 TL) kaydedilecek." : ""}`, "Uygula");
        if (!ok || !root.isConnected || !b.isConnected) return;
        const result = await completeCustomerPrices(command);
        if (root.isConnected && b.isConnected) { toast(`${result.count} işe aynı onaylı fiyat yazıldı`, "ok"); ctx.reload(); }
      } catch (error) {
        if (root.isConnected && b.isConnected) { errorBox.textContent = error.message || "Fiyatlar yazılamadı; hiçbir değişiklik yapılmadı."; errorBox.hidden = false; }
      } finally {
        priceCompleting = false;
        if (root.isConnected && b.isConnected) controls.forEach(control => { control.disabled = false; });
      }
    });
  const stPeriod = () => {
    const t = todayStr(), v = qs("[data-stper]", root).value;
    if (v === "month") return { from: t.slice(0, 7) + "-01", to: t };
    if (v === "q") return { from: addDays(t, -90), to: t };
    return { from: "", to: "" };
  };
  const drawStatementPreview = () => {
    const st = customerStatement(movements, cid, stPeriod());
    qs('[data-stpreview]', root).innerHTML = `<h3 style="margin:8px 0">Paylaşılacak ekstre özeti</h3><p class="tiny muted">Dönem başı devir: ${fmtTL(st.opening)} ₺ · Dönem borç artışı: ${fmtTL(st.debit)} ₺</p><div class="statgrid" style="grid-template-columns:repeat(2,minmax(0,1fr))">${stat(fmtTL(st.collected), 'Gerçek tahsilat ₺', 'ok')}${stat(fmtTL(st.otherDecrease), 'Diğer borç azalışı ₺')}${stat(fmtTL(st.closing), 'Kayıtlı dönem sonu bakiye ₺')}</div><p class="tiny muted">Diğer azalış, para alındığı anlamına gelmez. Sıfır bakiye tüm işlerin fiyatlandığını veya tahsil edildiğini göstermez.${groups.length ? ` Bu müşteride toplam ${groups.reduce((n,g)=>n+g.works.length,0)} fiyatsız iş bakiyeye dahil değil.` : ''}</p>`;
  };
  qs('[data-stper]', root).addEventListener('change', drawStatementPreview);
  drawStatementPreview();
  qs("[data-stwa]", root).addEventListener("click", async () => {
    const per = stPeriod();
    const st = customerStatement(movements, cid, per);
    await shareText(statementText(c ? c.name : "Müşteri", st, { ...per, today: todayStr() }));
  });
  qs("[data-stcsv]", root).addEventListener("click", () => {
    const st = customerStatement(movements, cid, stPeriod());
    downloadBlob(new Blob([statementCsv(st)], { type: "text/csv;charset=utf-8" }), `Ekstre_${(c ? c.name : "musteri").replace(/[^\wÇĞİÖŞÜçğıöşü]+/g, "_")}_${todayStr()}.csv`);
  });
  qs("[data-duzelt]", root).addEventListener("click", async () => {
    const amt = await promptDialog(
      "Manuel Düzeltme",
      "Tutar (alacak için −, borç için +)",
    );
    if (amt === null) return;
    const reason = await promptDialog("Zorunlu: Düzeltme nedeni", "Neden");
    if (!reason) {
      toast("Neden girilmeden düzeltme yapılmaz", "err");
      return;
    }
    await db.saveNew(
      "cari_movements",
      {
        date: todayStr(),
        customer_id: cid,
        type: "Duzeltme",
        amount: Number(String(amt).replace(",", ".")),
        reason,
      },
      "Manuel düzeltme: " + reason,
    );
    toast("Düzeltme işlendi", "ok");
    ctx.reload();
  });
}

// ============ KASA ============
async function cash(ctx) {
  const sub = ctx.parts[1];
  if (sub === "new") return cashForm(ctx);
  const { root, db, names } = ctx;
  const range=financeRange(ctx.query||{},todayStr());
  if(range.error){root.innerHTML=appbar('Kasa / Tahsilat')+notice('warn',range.error);return;}
  const rows = (await db.getAll("cash_records"))
    .filter(isActive).filter(r=>(!range.from||r.date>=range.from)&&r.date<=range.to&&(!ctx.query.cash_type||r.cash_type===ctx.query.cash_type)&&(!ctx.query.cash_status||r.cash_status===ctx.query.cash_status))
    .sort((a, b) =>
      b.date + (b.created_at || "") < a.date + (a.created_at || "") ? -1 : 1,
    );
  root.innerHTML =
    appbar(
      "Kasa / Tahsilat",
      "Personelde → Teslim Bildirildi → Kasaya Teslim",
    ) +
    `
    <div style="height:10px"></div>
    ${range.explicit?notice('info','Seçili dönem: '+(range.from?trDate(range.from)+' – ':'')+trDate(range.to))+'<a class="btn" href="#/kasa">Tüm kayıtlar</a>':''}
    <div data-list></div>
    <div class="actionbar"><button class="btn primary" data-go="#/finans/kasa/new">+ Tahsilat / Kasa İşlemi</button></div>`;
  const listEl = qs("[data-list]", root);
  if (!rows.length) listEl.innerHTML = emptyState("💰", "Kayıt yok");
  else
    pagedRender(listEl, rows, (c) =>
      li({
        ic: "💰",
        href: "#/kasa/" + c.id,
        t1: `${esc(c.cash_type || "")} · ${esc(names.personnel[c.personnel_id] || "")}`,
        t2: `${trDate(c.date)}${names.customers[c.customer_id] ? " · " + esc(names.customers[c.customer_id]) : ""}${c.description ? " · " + esc(c.description) : ""}`,
        badgeHtml: statusBadge(c.cash_status || ""),
        end: `<div class="amt nowrap">${fmtTL(c.amount)} ₺</div>${nextCashStatus(c.cash_status) ? `<button class="btn sm" data-next="${c.id}" style="margin-top:5px">${nextCashStatus(c.cash_status) === "TESLIM_BILDIRILDI" ? "Teslim Bildir" : "Kasaya Teslim"}</button>` : ""}`,
      }),
    );
  listEl.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-next]");
    if (!b) return;
    const rec = await db.get("cash_records", b.dataset.next);
    const nx = nextCashStatus(rec.cash_status);
    await db.saveExisting(
      "cash_records",
      rec,
      { cash_status: nx },
      "Durum: " + nx,
    );
    toast("Durum: " + nx, "ok");
    ctx.reload();
  });
}

async function cashForm(ctx) {
  const { root, db, query = {} } = ctx;
  const [customers, personnel, banks] = await Promise.all([
    db.listActive("customers"),
    db.listActive("personnel"),
    db.listActive("bank_accounts"),
  ]);
  root.innerHTML =
    appbar(
      "+ Kasa / Tahsilat",
      "Muhasebe kesinleştirmesi değildir; saha akışıdır",
    ) +
    `
    <form data-form novalidate>
      ${fDate("Tarih", "date", todayStr())}
      ${fSelect("İşlem Türü", "cash_type", CASH_TYPES, "Müşteriden Para Alındı", { empty: false })}
      ${fNum("Tutar (₺)", "amount", query.amount || "", { req: true, step: "any" })}
      <div class="formgrid2">
        ${fSelect(
          "Personel",
          "personnel_id",
          personnel.map((p) => ({ v: p.id, t: p.name })),
          "",
        )}
        ${fSelect(
          "Müşteri",
          "customer_id",
          customers.map((c) => ({ v: c.id, t: customerLabel(c, customers) })),
          query.customer_id || "",
        )}
      </div>
      ${fSelect("Ödeme Şekli", "payment_method", PAYMENT_METHODS, "Nakit", { empty: false })}
      ${fSelect(
        "Banka Hesabı",
        "bank_account_id",
        [...banks.map((b) => ({ v: b.id, t: b.name })),{v:"__new_bank__",t:"+ Yeni banka hesabı"}],
      )}
      <p data-bank-help class="small">Hesap yoksa Banka Hesapları ekranından ekleyin. Eski tarihli havale girecekseniz hesap açılış tarihini kontrol edin. <button type="button" class="btn sm" data-new-bank>+ Yeni banka hesabı</button></p>
      ${fArea("Açıklama", "description", "")}
    </form>
    <div class="actionbar"><button class="btn primary" data-save>Kaydet</button></div>`;
  if(query.bank_return==='1'&&bankReturnCash){for(const key of ['date','cash_type','amount','customer_id','personnel_id','payment_method','description']){const el=qs('[name='+key+']',root);if(el&&bankReturnCash[key]!=null)el.value=bankReturnCash[key];}qs('[name=bank_account_id]',root).value=query.bank_account_id||bankReturnCash.bank_account_id||'';bankReturnCash=null;}
  const openBank=()=>{bankReturnCash={...collectForm(root),bank_account_id:''};go('#/bankalar/new?return_to=cash');};
  qs('[data-new-bank]',root).onclick=openBank;
  qs('[name=bank_account_id]',root).addEventListener('change',e=>{if(e.target.value==='__new_bank__')openBank();});
  const syncBank = () => {
    const on =
      qs("[name=cash_type]", root).value === "Müşteriden Para Alındı" &&
      qs("[name=payment_method]", root).value === "Havale";
    const bank = qs("[name=bank_account_id]", root),
      person = qs("[name=personnel_id]", root);
    bank.closest(".field").hidden = !on;
    qs('[data-bank-help]',root).hidden=!on;
    bank.disabled = !on;
    person.closest(".field").hidden = on;
    person.disabled = on;
    if (on) person.value = "";
  };
  qs("[name=payment_method]", root).addEventListener("change", syncBank);
  qs("[name=cash_type]", root).addEventListener("change", syncBank);
  syncBank();
  const requestId = ctx.core.uuid();
  let cashSaving = false;
  qs("[data-save]", root).addEventListener("click", async () => {
    if (cashSaving) return;
    cashSaving = true;
    qs("[data-save]", root).disabled = true;
    try {
      const val = collectForm(qs("[data-form]", root));
      if (!(Number(val.amount) > 0)) {
        throw Error("Pozitif tutar girin");
      }
      const fields = {
        request_id: requestId,
        date: val.date,
        cash_type: val.cash_type,
        amount: Number(val.amount),
        personnel_id: val.personnel_id || null,
        customer_id: val.customer_id || null,
        payment_method: val.payment_method,
        description: val.description || "",
        cash_status:
          val.personnel_id &&
          ["Müşteriden Para Alındı", "Personelde Para"].includes(val.cash_type)
            ? "PERSONELDE"
            : val.cash_type === "Kasaya Teslim Bildirildi"
              ? "TESLIM_BILDIRILDI"
              : "KASAYA_TESLIM_EDILDI",
      };
      const created =
        val.cash_type === "Müşteriden Para Alındı" &&
        val.payment_method === "Havale"
          ? await customerBankReceipt(
              {
                date: val.date,
                customer_id: val.customer_id,
                bank_account_id: val.bank_account_id,
                amount: val.amount,
                note: val.description,
              },
              requestId,
            )
          : await db.saveNew("cash_records", fields, "Kasa kaydı");
      toast("Kaydedildi", "ok");
      go("#/finans/kasa");
    } catch (e) {
      toast(e.message, "err");
    } finally {
      cashSaving = false;
      qs("[data-save]", root) && (qs("[data-save]", root).disabled = false);
    }
  });
}

// ============ GİDER ============
async function expenses(ctx) {
  const sub = ctx.parts[1];
  if (sub === "new") return expenseForm(ctx);
  const { root, db, names, query } = ctx;
  const q = query.q || "";
  const kind = query.k || "";
  const per = query.p || "month";
  const today = todayStr();
  const range=financeRange(query,today,per === "month" ? today.slice(0,8)+"01" : per === "3m" ? addDays(today,-90) : "");
  if(range.error){root.innerHTML=appbar('Masraflar')+notice('warn',range.error);return;}
  const {from,to}=range;
  const d = await db.dumpAll();
  const { costRows, costTotals, COST_KINDS } = await import("./costs-core.js");
  const all = costRows(d, { from, to, fuelRefPrice: await db.metaGet("fuel_ref_price") });
  const tot = costTotals(all);
  const expenseRecs = (d.expense_records || []).filter(isActive);
  let rows = all.filter((r) => (!kind || r.kind === kind) && matchSearch(`${r.label} ${r.sub || ""} ${COST_KINDS[r.kind]}`, q));
  const attMap = await db.attachmentsCountMap();
  const link = (k, p, reset=false) => "#/gider?" + new URLSearchParams({ ...(k ? { k } : {}), p, ...(!reset&&range.explicit?{from,to}:{}), ...(q ? { q } : {}) }).toString();
  const chip = (k, label, amt) => `<button class="chip ${kind === k ? "on" : ""}" data-go="${link(k, per)}">${label}${amt != null ? ` <b>${fmtTL(amt)}</b>` : ""}</button>`;
  root.innerHTML =
    appbar("Masraflar", `${rows.length} kayıt · ${fmtTL(rows.reduce((n, r) => n + r.amount, 0))} ₺`) +
    `
    <div style="height:10px"></div>
    <div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:6px">
      ${[["month", "Bu ay"], ["3m", "Son 3 ay"], ["all", "Tümü"]].map(([p, t]) => `<button class="chip ${!range.explicit&&per === p ? "on" : ""}" data-go="${link(kind, p,true)}">${t}</button>`).join("")}
    </div>
    <div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:8px">
      ${chip("", "Hepsi", tot.total)}${chip("gider", "Gider", tot.gider)}${chip("yakit", "Yakıt", tot.yakit)}${chip("bakim", "Bakım", tot.bakim)}${chip("esnaf", "Esnaf", tot.esnaf)}${tot.dokum ? chip("dokum", "Döküm", tot.dokum) : ""}${tot.personel ? chip("personel", "Maaş", tot.personel) : ""}
    </div>
    <div class="muted tiny" style="margin:0 2px 8px">Masraf = gider + araca verilen yakıt + bakım/arıza + esnafa veresiye alış + döküm ücreti + personel maaşı (puantajda ay kapatılınca; avans ayrıca sayılmaz). Depoya alınan mazot araca verildikçe "Yakıt" olarak sayılır.</div>
    ${range.explicit?notice('info','Seçili dönem: '+(from?trDate(from)+' – ':'')+trDate(to)):''}
    ${dumpCostBreakdown(all)}
    ${pendingFuelSummary(d,{from,to}).count?notice("warn",pendingFuelSummary(d,{from,to}).warning):""}
    ${tot.dokum && all.some((r) => r.kind === "gider" && /döküm/i.test(r.label)) ? notice("warn", "Ayrıca yazılmış döküm giderleri var. Aynı kesintiyse Ortak Döküm Hesabı'nda fişe bağlayın; kayıtları silmeden tek maliyet olarak izleyin. Yüklemeyi yalnız gerçekten sahaya yatırılan paraysa yükleme olarak işaretleyin.") : ""}
    ${tot.personel && all.some((r) => r.kind === "gider" && /personel|maaş|maas|avans/i.test(r.label)) ? notice("warn", "Maaş puantajdan masrafa yazılıyor; giderlerde de \"Personel\" kaydı var. Aynı maaşı ya da avansı gider olarak da girdiyseniz iki kez sayılır — gider kaydını silin.") : ""}
    ${searchBar("Kategori, araç, esnaf, açıklama…", q)}
    <div data-list data-record-count="${rows.length}"></div>
    <div class="actionbar"><button class="btn primary" data-go="#/gider/new">+ Gider</button></div>`;
  const listEl = qs("[data-list]", root);
  const IC = { gider: "💸", yakit: "⛽", bakim: "🔧", esnaf: "🧾", dokum: "🚛", personel: "👷" };
  if (!rows.length) listEl.innerHTML = emptyState("💸", per === "month" ? "Bu ay masraf yok" : "Masraf yok");
  else
    pagedRender(listEl, rows, (r) => {
      const e = r.kind === "gider" ? expenseRecs.find((x) => x.id === r.id) : null;
      return li({
        id: r.kind === "gider" ? r.id : "",
        href: r.kind === "gider" ? "" : r.href,
        ic: IC[r.kind],
        t1: `<span class="record-expense-label">${esc(r.label)}</span><strong class="record-expense-amount">${r.kind==="dokum"&&r.remaining_estimated_amount==null?"bilinen ":""}${fmtTL(r.amount)} ₺</strong>`,
        t2: `${trDate(r.date)} · ${esc(COST_KINDS[r.kind])}${r.sub ? " · " + esc(r.sub) : ""}${e && attMap[e.id] ? " · 📷" + attMap[e.id] : ""}`,
        badgeHtml: e
          ? e.payment_method === "Personel Ödedi"
            ? statusBadge(e.reimbursement_status || "Bekliyor")
            : e.receipt === "Hayır"
              ? badge("Fişsiz", "warn")
              : ""
          : "",
      });
    });
  let st;
  qs("[data-search]", root).addEventListener("input", (ev) => {
    clearTimeout(st);
    st = setTimeout(
      () => go("#/gider?" + new URLSearchParams({ ...(kind ? { k: kind } : {}), p: per, q: ev.target.value }).toString()),
      450,
    );
  });
  listEl.addEventListener("click", async (e) => {
    const card = e.target.closest(".li");
    if (!card) return;
    const rec = expenseRecs.find((r) => r.id === card.dataset.rid);
    if (rec) await expenseDetail(db, rec, names);
  });
}

// Gider detayı + fiş fotoğrafları (dosyalar yalnızca bu cihazdaki veritabanında durur)
async function expenseDetail(db, e, names) {
  const atts = await db.attachmentsFor("expense", e.id);
  const sh = sheet(`
    <h3>${esc(e.category || "Gider")} · ${fmtTL(e.amount)} ₺</h3>
    ${kv("Tarih", trDate(e.date))}
    ${kv("Ödeme", e.payment_method || "—")}
    ${kv("Personel", names.personnel[e.personnel_id] || "—")}
    ${e.description ? kv("Açıklama", e.description) : ""}
    ${e.company ? kv("Firma", e.company + (e.seller_tax_no ? " · VKN " + e.seller_tax_no : "")) : ""}
    ${e.invoice_no ? kv("Fatura / fiş no", e.invoice_no) : ""}
    ${e.ettn ? kv("ETTN", e.ettn) : ""}
    ${e.net_amount != null ? kv("KDV hariç / KDV", `${fmtTL(e.net_amount)} ₺ / ${e.kdv_amount != null ? fmtTL(e.kdv_amount) + " ₺" : "—"}`) : ""}
    ${Array.isArray(e.items) && e.items.length ? `<div class="section-title" style="margin-top:8px">Kalemler (${e.items.length})</div>` + e.items.map((i) => `<div class="row between small" style="padding:4px 0;border-bottom:1px solid var(--border)"><span>${i.code ? `<span class="muted tiny">${esc(i.code)}</span> ` : ""}${esc(i.desc)} <span class="muted">× ${Number(i.qty || 1).toLocaleString("tr-TR")}</span></span><b style="white-space:nowrap">${fmtTL(i.amount)} ₺</b></div>`).join("") : ""}
    <div data-photos style="margin-top:10px">${atts.length ? "" : '<span class="muted small">Bu giderde fiş fotoğrafı yok</span>'}</div>
    <button class="btn block" style="margin-top:12px" data-close>Kapat</button>`);
  const box = qs("[data-photos]", sh);
  for (const a of atts) box.insertAdjacentHTML("beforeend", await attachmentHTML(a));
  qs("[data-close]", sh).addEventListener("click", () => sheetClose());
}

async function expenseForm(ctx) {
  const { root, db } = ctx;
  const [personnel, vehicles, categories, suppliers] = await Promise.all([
    db.listActive("personnel"),
    db.listActive("vehicles"),
    db.listActive("expense_categories"),
    db.listActive("suppliers"),
  ]);
  const entry=entryContext(ctx.query,vehicles);
  if(entry?.error){root.innerHTML=appbar('+ Gider')+entryContextHTML(entry);return;}
  root.innerHTML =
    appbar("+ Gider", "Fiş fotoğrafı eklenebilir") +
    entryContextHTML(entry) +
    (entry?'<p class="tiny muted">Veresiye gider kaydedilirse esnaf hesabı açılır; Saha Akışı’nda normal gider satırı oluşturulmaz.</p>':'') +
    `
    <div class="notice info" style="margin-top:10px"><span>ℹ</span><span>Veresiye (açık hesap) çalıştığınız ustaysa aşağıdan ustayı seçin; borç <a href="#/esnaf">Esnaf Hesabı</a>'na yazılır. Aynı iş iki yerden girilirse sistem engeller.</span></div>
    <form data-form novalidate>
      ${fDate("Tarih", "date", entry?.values.date||todayStr())}
      <div class="formgrid2">
        ${fSelect("Kategori", "category", expenseCategoryNames({expense_categories:categories}), "Yakıt", { empty: false })}
        ${fNum("Tutar (₺)", "amount", "", { req: true, step: "any" })}
      </div>
      ${fNum("KDV % (biliniyorsa; tutar KDV dahil)", "kdv_rate", "", { step: "any" })}
      <div class="formgrid2">
        ${fSelect(
          "Personel",
          "personnel_id",
          personnel.map((p) => ({ v: p.id, t: p.name })),
          "",
        )}
        ${fSelect(
          "İlgili Araç",
          "vehicle_id",
          vehicles.map((v) => ({ v: v.id, t: v.name })),
          entry?.values.vehicle_id||"",
        )}
      </div>
      <div class="formgrid2">
        ${fSelect("Ödeme Şekli", "payment_method", PAYMENT_METHODS, "Şirket Ödedi", { empty: false })}
        ${fSelect("Fiş Var mı?", "receipt", ["Evet", "Hayır"], "Evet", { empty: false })}
      </div>
      <div class="field" data-reimb style="display:none">${fSelect("Personele Ödeme", "reimbursement_status", REIMBURSEMENT_STATUS, "Bekliyor", { empty: false })}</div>
      ${fSelect("Veresiye usta / esnaf (ops.)", "supplier_id", suppliers.map((s) => ({ v: s.id, t: s.name })), "", { emptyText: "— peşin / veresiye değil —" })}
      ${fText("Firma", "company", "")}
      ${fArea("Açıklama", "description", "")}
      <div class="field"><label>Fiş Fotoğrafı</label><input type="file" name="photo" accept="image/jpeg,image/png,image/webp"></div>
      <button type="button" class="btn block" data-gread hidden>🤖 Fişi Gemini ile oku ve formu doldur</button>
      <div data-gres></div>
    </form>
    <div class="actionbar"><button class="btn primary" data-save>Kaydet</button></div>`;
  // Gemini ile fiş okuma: yalnız formu doldurur; kaydetmek kullanıcının işidir
  {
    const { geminiSettings, geminiReadReceipt } = await import("./ai-gemini.js");
    const g = await geminiSettings(db);
    const photo = qs("input[name=photo]", root), btn = qs("[data-gread]", root), out = qs("[data-gres]", root);
    if (g.ready) photo.addEventListener("change", () => (btn.hidden = !photo.files[0]));
    btn.addEventListener("click", async () => {
      const f = photo.files[0];
      if (!f) return;
      btn.disabled = true;
      out.innerHTML = '<div class="muted small" style="margin:6px 0">Fiş okunuyor…</div>';
      try {
        const { checkFields } = await import("./ocr.js");
        const { withModelFallback } = await import("./ai-gemini.js");
        const r = await withModelFallback(db, (o) => geminiReadReceipt(f, o), { onSwitch: (a, b) => toast(`Gemini modeli değişti: ${a} → ${b}`, "ok") });
        const F = r.fields, set = (name, v) => { const el = qs(`[name=${name}]`, root); if (el && v != null && v !== "") { el.value = v; el.style.outline = "2px solid var(--accent,#f5a623)"; } };
        set("date", F.date);
        set("amount", F.total);
        set("kdv_rate", F.kdv_rate);
        set("company", F.firma);
        const cat = F.fuel_type ? "Yakıt" : F.category_suggestion;
        if (cat && [...qs("select[name=category]", root).options].some((o) => o.value === cat)) set("category", cat);
        if (F.plate) {
          const hit = vehicles.find((v) => String(v.plate || v.name || "").toUpperCase().replace(/\s+/g, "") === F.plate);
          if (hit) set("vehicle_id", hit.id);
        }
        const desc = qs("[name=description]", root);
        if (desc && !desc.value && F.firma) set("description", "Fiş: " + F.firma + (F.doc_no ? " · " + F.doc_no : ""));
        const firmKey = String(F.firma || "").toLocaleLowerCase("tr-TR").split(/\s+/)[0] || "";
        const sup = firmKey.length >= 3 ? suppliers.find((x) => String(x.name || "").toLocaleLowerCase("tr-TR").includes(firmKey)) : null;
        const checks = checkFields(F.fuel_type || F.liters ? "Akaryakıt Fişi" : "Gider Fişi", F);
        out.innerHTML =
          notice("info", "Turuncu çerçeveli alanlar fişten dolduruldu. Kontrol edin, sonra Kaydet'e basın.") +
          (F.total == null ? notice("warn", "Toplam tutar fişte net okunamadı; elle girin.") : "") +
          checks.map((c) => notice(c.level === "error" ? "danger" : "warn", c.text)).join("") +
          (sup ? notice("warn", `"${sup.name}" Esnaf Hesabı'nda kayıtlı. Veresiye ise yukarıdan ustayı seçin.`) : "") +
          (r.rejected.length ? `<div class="muted tiny">Doğrulanamayıp atlanan: ${esc(r.rejected.join("; "))}</div>` : "");
      } catch (e) {
        out.innerHTML = notice("warn", e.message || String(e));
      }
      btn.disabled = false;
    });
  }
  const pmSel = qs("select[name=payment_method]", root);
  pmSel.addEventListener("change", () => {
    qs("[data-reimb]", root).style.display =
      pmSel.value === "Personel Ödedi" ? "block" : "none";
  });
  bindSafeFormSave(root,db,async save => {
    const val = save.values;
    if (!(Number(val.amount) > 0)) {
      toast("Pozitif tutar girin", "err");
      return;
    }
    if (val.supplier_id) {
      // Veresiye: gider yeniden yazılmaz, usta hesabına borç olarak (tek kayıt) girilir.
      const saved = await save.external('payables',val,async key=>{
        const d=await db.dumpAll(),s=d.suppliers.find(x=>x.id===val.supplier_id);
        const res=await createCreditBill(ctx,d,s,{
          date:val.date,amount:val.amount,description:val.description||val.category,
          category:val.category,vehicle_id:val.vehicle_id||null,kdv_rate:val.kdv_rate,
        },{key});
        return res?.rec||null;
      });
      if(!saved)return;
      await save.attach('payable',save.files.photo);
      save.finish(()=>{toast('Veresiye alış kaydedildi','ok');go('#/esnaf/'+val.supplier_id);});
      return;
    }
    if(!save.record) {
      const d = await db.dumpAll();
      const dup = findDuplicates(d, { date: val.date, amount: val.amount }).bills;
      if (dup.length) {
        const who = d.suppliers.find((x) => x.id === dup[0].party_id)?.name || "usta";
        const ok = await confirmDialog(
          "Bu iş Esnaf Hesabı'nda kayıtlı",
          `${who} · ${trDate(dup[0].date)} · ${fmtTL(dup[0].gross_total)} ₺ · ${dup[0].items?.[0]?.description || dup[0].description || ""}. Aynı iş ise gider olarak tekrar girmeyin.`,
          "Farklı bir iş, kaydet",
        );
        if (!ok) return;
      }
    }
    const fields = {
      date: val.date,
      category: val.category,
      kdv_rate:
        val.kdv_rate !== "" && val.kdv_rate != null
          ? Number(val.kdv_rate)
          : null,
      amount: Number(val.amount),
      personnel_id: val.personnel_id || null,
      vehicle_id: val.vehicle_id || null,
      payment_method: val.payment_method,
      receipt: val.receipt,
      reimbursement_status:
        val.payment_method === "Personel Ödedi"
          ? val.reimbursement_status || "Bekliyor"
          : null,
      company: val.company || "",
      description: val.description || "",
    };
    await save.saveNew("expense_records", fields, "Gider");
    await save.attach('expense',save.files.photo);
    save.finish(()=>{toast("Gider kaydedildi", "ok");go(entrySaveHash(entry,'expense',fields)||"#/gider");});
  });
}
