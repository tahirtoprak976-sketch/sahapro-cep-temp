import {prepareListNavigation,mountListWorkspace,listRoute} from './list-workspace.js';
import {startRemoteApproved} from './remote-approved-runner.js';
import {startLiveAccess} from './live-access-runner.js';
import {startCentralMirror} from './central-mirror-runner.js';
import {mountWorkspaceMenu} from './workspace-menu.js';
import {installFormAccessibility} from './form-accessibility.js';
import {installRecordRefresh} from "./record-refresh.js";
import * as partsScreen from "./parts-ui.js";
import { allowUpdate, trackUpdateEdits } from "./update-safety.js";
import * as solo from "./solo-ui.js";
import * as enterprise from "./enterprise.js";
import * as esnaf from "./esnaf.js";
import * as aiScreen from "./ai-screen.js";
import * as assistant from "./assistant.js";
import * as mergeScreen from "./merge.js";
import * as whoCheck from "./who-check.js";
import * as yardScreen from "./yard.js";
import * as fuelPayScreen from "./fuel-pay.js";
import * as collectScreen from "./collect.js";
import * as quoteCalcScreen from "./quote-calc.js";
import * as waBulkScreen from "./wa-bulk.js";
import * as payrollScreen from "./payroll.js";
import * as maintScreen from "./maint.js";
import * as reportScreen from "./report-ui.js";
import * as cashScreen from "./cashflow.js";
import * as dumpAccScreen from "./dump-account-ui.js";
import * as priceHealthScreen from "./price-health-ui.js";
import * as haulScreen from "./haul-ui.js";
import * as jobScreen from "./job-ui.js";
import * as leaveScreen from "./leave-ui.js";
import * as securityScreen from "./security.js";
import * as integrityScreen from "./integrity-ui.js";
import * as invoiceScreen from "./invoice-ui.js";
import * as driverScreen from "./driver.js";
import * as pro from "./pro.js";
// SAHAPRO SOLO — uygulama iskeleti: boot, router, alt navigasyon, PIN, SW güncelleme
import * as core from "./core.js";
import * as db from "./db.js";
import { qs, qsa, toast, go, back, sheet, sheetClose, esc } from "./ui.js";
import { screen as dashScreen } from "./m-dash.js";
import { screen as workScreen } from "./m-work.js";
import { screen as finScreen } from "./m-finance.js";
import { screen as opsScreen } from "./m-ops.js";
import { screen as crmScreen } from "./m-crm.js";

// ---- Modül yönlendirme tablosu ----
const MODULES = {
  "saha-gelen":async ctx=>(await import("./field-ui.js")).screen(ctx),
  "haftalik-para":async ctx=>(await import("./weekly-finance-ui.js")).screen(ctx),
  "izin-puantaj":async ctx=>(await import("./personnel-legal/ui.js")).screen(ctx),
  "odeme-takibi":async ctx=>(await import('./payment-agenda-ui.js')).screen(ctx),
  "saha-akisi":async ctx=>(await import("./field-stream-ui.js")).screen(ctx),
  "isletme-panosu":async ctx=>(await import("./business-overview-ui.js")).screen(ctx),
  sozlesmeler: pro.screen,
  dokum: pro.screen,
  ocak: pro.screen,
  tahsilat: finScreen,
  "": dashScreen,
  gunsonu: dashScreen,
  daha: dashScreen,
  raporlar: dashScreen,
  yonetici: dashScreen,
  isler: workScreen,
  fisler: workScreen,
  whatsapp: workScreen,
  gecmis: async(ctx) => (await import("./history-ui.js")).screen(ctx),
  finans: finScreen,
  "santiye-kar": async(ctx) => (await import("./site-profit-ui.js")).siteProfitScreen(ctx),
  teklif: finScreen,
  hakedis: finScreen,
  cari: finScreen,
  kasa: finScreen,
  gider: finScreen,
  fiyat: finScreen,
  "toplu-fiyat": async(ctx)=>(await import("./bulk-pricing-ui.js")).screen(ctx),
  yakit: opsScreen,
  depo: opsScreen,
  filo: opsScreen,
  "filo-kar": opsScreen,
  bakim: opsScreen,
  personel: opsScreen,
  taseron: opsScreen,
  musteriler: crmScreen,
  santiyeler: crmScreen,
  belgeler: crmScreen,
  "belge-bagla": crmScreen,
  tara: crmScreen,
  ara: crmScreen,
  ayarlar: crmScreen,
  cop: crmScreen,
};
const SECTION = {
  "izin-puantaj":"daha",
  "odeme-takibi":"finans",
  "haftalik-para":"finans",
  "isletme-panosu":"ana",
  "saha-akisi":"ana",
  "": "ana",
  "akilli-asistan": "asistan",
  gunsonu: "ana",
  isler: "isler",
  whatsapp: "isler",
  "whatsapp-toplu": "isler",
  gecmis: "isler",
  fisler: "fisler",
  belgeler: "fisler",
  "belge-bagla": "fisler",
  tara: "fisler",
  finans: "finans",
  // Finans girişleri ve alt defterleri aynı alt menüde kalır.
  tahsilat: "finans",
  sozlesmeler: "finans",
  esnaf: "finans",
  tedarikciler: "finans",
  alislar: "finans",
  odemeler: "finans",
  bankalar: "finans",
  vadeler: "finans",
  satinalma: "finans",
  ucretler: "finans",
  "gider-kategorileri": "finans",
  ceksenet: "finans",
  maliyet: "finans",
  saticicari: "finans",
  yaslandirma: "finans",
  "banka-tahsilat": "finans",
  "banka-transfer": "finans",
  "banka-aktarim": "finans",
  teklif: "finans",
  "teklif-hesap": "finans",
  "teklif-karsilastir": "finans",
  "teklif-sonuc": "finans",
  "detayli-rapor": "daha",
  nakit: "finans",
  "filo-kar": "finans",
  "santiye-kar": "finans",
  "dokum-hesap": "daha",
  "dokum-hareket": "daha",
  "is-sozlesmeleri": "daha",
  "is-sozlesmesi": "daha",
  "malzeme-katsayilari": "daha",
  "fiyat-saglik": "finans",
  izinler: "daha",
  guvenlik: "daha",
  "veri-sagligi": "daha",
  fatura: "finans",
  hakedis: "finans",
  cari: "finans",
  kasa: "finans",
  gider: "finans",
  fiyat: "finans",
  "toplu-fiyat": "finans",
};
const NAV = [
  { sec: "ana", hash: "#/", ic: "⌂", t: "ANA SAYFA" },
  { sec: "isler", hash: "#/isler", ic: "⚒", t: "İŞLER" },
  { sec: "asistan", hash: "#/akilli-asistan", ic: "🤖", t: "ASİSTAN" },
  { sec: "fisler", hash: "#/fisler", ic: "🧾", t: "FİŞLER" },
  { sec: "finans", hash: "#/finans", ic: "₺", t: "FİNANS" },
  { sec: "daha", hash: "#/daha", ic: "⋯", t: "DAHA FAZLA" },
];

// ---- İsim haritaları (her ekran render'ında taze) ----
export async function buildNames() {
  const [c, s, v, p, ds] = await Promise.all([
    db.listActive("customers"),
    db.listActive("sites"),
    db.listActive("vehicles"),
    db.listActive("personnel"),
    db.listActive("dump_sites"),
  ]);
  const m = { customers: {}, sites: {}, vehicles: {}, personnel: {}, dump_sites: {} };
  for (const r of ds) m.dump_sites[r.id] = r.name;
  for (const r of c) m.customers[r.id] = r.name;
  for (const r of s) m.sites[r.id] = r.name;
  for (const r of v) m.vehicles[r.id] = r.name;
  for (const r of p) m.personnel[r.id] = r.name;
  return m;
}

// ---- Router ----
function parseHash() {
  const raw = (location.hash || "#/").slice(1);
  const [path, qsStr] = raw.split("?");
  let parts;
  try { parts = path.split("/").filter(Boolean).map(decodeURIComponent); }
  catch { return {parts:["__invalid_route__"],query:{},invalid:true}; }
  if (
    parts[0] === "finans" &&
    [
      "kasa",
      "gider",
      "teklif",
      "fiyat",
      "hakedis",
      "cari",
      "sozlesmeler",
    ].includes(parts[1])
  )
    parts.shift();
  const query = Object.fromEntries(new URLSearchParams(qsStr || ""));
  return { parts, query };
}

const isDriverPhone = () => { try { return localStorage.getItem("sp_driver") === "1"; } catch (e) { return false; } };
const isStandalone = () => { try { return navigator.standalone === true || matchMedia("(display-mode: standalone)").matches; } catch (e) { return false; } };
async function firstRunChoice() {
  let role = null;
  try { role = localStorage.getItem("sp_role"); } catch (e) { return false; }
  if (role === "boss") return false;
  // Eski şoför giriş sayfası, bağlantı kurulmadan da rolü değiştirebiliyordu.
  // Çelişkide iş sayısından yetki çıkarma. Bağlı şoförün çıkış kanıtını koru.
  const recover = !!role || localStorage.getItem("sp_driver_cfg") !== null;
  if (!recover && (await db.getAll("work_records")).filter((w) => !w.deleted_at).length > 5) { try { localStorage.setItem("sp_role", "boss"); } catch (e) {} return false; }
  const root = qs("#screen");
  qs("#bottomnav").hidden = true;
  root.innerHTML = `<div style="padding:28px 18px;max-width:520px;margin:0 auto">
    <h2 style="margin:0 0 6px">${recover ? "Telefon rolünü doğrulayın" : "SAHAPRO'ya hoş geldiniz"}</h2>
    ${recover ? '<p>Bu telefonda etkin şoför bağlantısı görünmüyor. Personel merkezini açmak için yönetici seçimini doğrulayın. Kayıtlarınız korunur.</p>' : ""}
    <div class="muted small" style="margin-bottom:16px">Bu telefonu kim kullanacak?</div>
    <div class="card"><b>🚚 Şoför / operatör</b>
      <div class="small muted" style="margin:6px 0">Patronun WhatsApp'tan gönderdiği mesajı (ya da bağlantıyı) kopyalayıp aşağıya yapıştırın.</div>
      <textarea data-link rows="3" placeholder="Bağlantıyı buraya yapıştırın" style="width:100%"></textarea>
      <button class="btn primary block" data-drv style="margin-top:8px;min-height:50px">Şoför ekranını aç</button>
    </div>
    <div class="card"><b>🏢 Patron / yönetici</b>
      <div class="small muted" style="margin:6px 0">İşletmenin tüm kayıtlarını bu telefonda tutacaksanız.</div>
      <button class="btn block" data-boss style="min-height:50px">Yönetici olarak devam et</button>
    </div></div>`;
  qs("[data-drv]", root).addEventListener("click", () => {
    const m = /[#&?]k=([A-Za-z0-9_-]{20,})/.exec(qs("[data-link]", root).value) || /^\s*([A-Za-z0-9_-]{40,})\s*$/.exec(qs("[data-link]", root).value);
    if (!m) return toast("Bağlantı bulunamadı; patronun gönderdiği mesajın tamamını yapıştırın", "err");
    location.hash = "#/sofor?k=" + m[1];
  });
  qs("[data-boss]", root).addEventListener("click", async () => {
    // Daha önce şoför telefonu olarak kurulduysa: yalnız patronun verdiği çıkış koduyla yönetici olur
    const savedConfig = localStorage.getItem("sp_driver_cfg");
    let dcfg;
    try { dcfg = JSON.parse(savedConfig); }
    catch { return toast("Şoför bağlantısı okunamadı. Verileri silmeden destek alın.", "err"); }
    if (savedConfig !== null && !(await import("./driver-delivery.js")).validConfig(dcfg)) return toast("Şoför bağlantısı doğrulanamadı.", "err");
    if (dcfg?.xk) {
      const { exitProof } = await import("./driver.js");
      if (!(await exitProof(dcfg.xk, "Bu telefon şoför telefonu"))) return;
    }
    if (isDriverPhone() || localStorage.getItem("sp_driver_cfg") !== savedConfig) return location.reload();
    try { localStorage.setItem("sp_role", "boss"); }
    catch { return toast("Yönetici seçimi kaydedilemedi. Telefon depolamasını kontrol edin.", "err"); }
    if (recover) return renderCurrent();
    toast("Önce yönetici kilidini kurun: telefonunuzu eline alan kimse kayıtları göremesin", "ok");
    location.hash = "#/guvenlik"; renderCurrent();
  });
  return true;
}

export async function renderCurrent(refresh) {
  const listRestore=prepareListNavigation();
  const { parts, query, invalid } = parseHash();
  document.body.classList.toggle("record-list-page",!invalid&&!!listRoute(location.hash));
  // Şoför telefonu: yalnız şoför ekranı (menü, asistan ve patron ekranları gizli)
  const driverMode = (() => { try { return localStorage.getItem("sp_driver") === "1"; } catch (e) { return false; } })();
  if (driverMode && parts[0] !== "sofor") { location.replace("#/sofor"); return; }
  // Ana ekrandan açılan uygulama (özellikle iPhone): Safari'den ayrı, boş hafızayla ve bağlantısız açılır.
  // Bu telefonun kimin olduğu bilinmiyorsa önce sorulur; şoför bağlantısını yapıştırır → şoför ekranı.
  if (!driverMode && parts[0] !== "sofor" && (await firstRunChoice())) return;
  const previousRoot = qs("#screen");
  const root = previousRoot.cloneNode(false);
  delete root.dataset.viewReady;
  delete root.dataset.recordWorkspace;
  delete root.dataset.listDensity;
  root.classList.remove("record-workspace");
  previousRoot.replaceWith(root);
  if(invalid){root.innerHTML='<section class="card" data-invalid-route><h1>Bağlantı açılamadı</h1><p>Adres eksik veya bozuk. Ana sayfaya dönüp kaydı uygulamanın içinden açın.</p><button class="btn primary" data-go="#/">Ana sayfaya dön</button></section>';root.dataset.viewReady='1';renderNav('');return;}
  const mod = MODULES[parts[0] || ""] || dashScreen;
  const names = await buildNames();
  const ctx = {
    root,
    parts,
    query,
    names,
    go,
    back,
    toast,
    sheet,
    sheetClose,
    esc,
    db,
    core,
    reload: renderCurrent,
    customerFilters: refresh?.previousRoot === previousRoot && refresh.hash === location.hash
      ? refresh.selected : undefined,
  };
  root.innerHTML =
    '<div style="padding:40px 0"><div class="skel" style="height:120px;margin-bottom:10px"></div><div class="skel" style="height:64px;margin-bottom:8px"></div><div class="skel" style="height:64px"></div></div>';
  try {
    const soloHandled = (await partsScreen.screen(ctx)) || (await driverScreen.screen(ctx)) || (await esnaf.screen(ctx)) || (await aiScreen.screen(ctx)) || (await assistant.screen(ctx)) || (await mergeScreen.screen(ctx)) || (await whoCheck.screen(ctx)) || (await yardScreen.screen(ctx)) || (await fuelPayScreen.screen(ctx)) || (await collectScreen.screen(ctx)) || (await quoteCalcScreen.screen(ctx)) || (await waBulkScreen.screen(ctx)) || (await payrollScreen.screen(ctx)) || (await leaveScreen.screen(ctx)) || (await securityScreen.screen(ctx)) || (await integrityScreen.screen(ctx)) || (await maintScreen.screen(ctx)) || (await reportScreen.screen(ctx)) || (await cashScreen.screen(ctx)) || (await dumpAccScreen.screen(ctx)) || (await priceHealthScreen.screen(ctx)) || (await haulScreen.screen(ctx)) || (await jobScreen.screen(ctx)) || (await invoiceScreen.screen(ctx)) || (await solo.screen(ctx));
    const enterpriseHandled = soloHandled || await enterprise.screen(ctx);
    const handled = enterpriseHandled || (await pro.screen(ctx));
    if (!handled) await mod(ctx);
    if (!root.isConnected) return;
    if (!handled) await pro.augment(ctx);
    if (!enterpriseHandled) await enterprise.augment(ctx);
    await solo.augment(ctx);
    if(parts[0]==="daha")mountWorkspaceMenu(root);
    professionalIcons(root);
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="notice danger" style="margin-top:20px"><span>⛔</span><span>Ekran yüklenirken hata: ${esc(e.message || e)}</span></div><button class="btn block" data-go="#/">Ana Sayfaya Dön</button>`;
  }
  if (!root.isConnected) return;
  renderBrandShell(parts[0] || "");
  renderNav(parts[0] || "");
  professionalIcons(qs("#bottomnav"));
  const drv = (() => { try { return localStorage.getItem("sp_driver") === "1"; } catch (e) { return false; } })();
  document.body.classList.toggle("driver-mode", drv);
  if (drv) { qs("#bottomnav").hidden = true; if (qs("#ai-fab")) qs("#ai-fab").hidden = true; const sh = document.getElementById("brand-shell"); if (sh) sh.hidden = true; }
  root.dataset.viewReady="1";
  if(!mountListWorkspace(root,listRestore))window.scrollTo(0, 0);
}

const OFFICE_NAV = [
  ["", "Genel Bakış"], ["isler", "İş Hareketleri"], ["fisler", "Dijital Fişler"],
  ["musteriler", "Müşteriler"], ["santiyeler", "Şantiyeler"], ["filo", "Filo ve Bakım"],
  ["personel", "Personel"], ["yakit", "Yakıt"], ["depo", "Depo Tankı"],
  ["teklif", "Teklifler"], ["sozlesmeler", "Sözleşmeler"], ["hakedis", "Hakedişler"],
  ["cari", "Cari Hesaplar"], ["kasa", "Kasa"], ["belgeler", "Belge Merkezi"],
  ["raporlar", "Rapor Merkezi"], ["gunsonu", "Gün Sonu"], ["gecmis", "Geçmiş İş Aktarımı"],
  ["sayac", "Sayaç Okumaları"], ["vardiya", "Görev Planı"], ["zimmet", "Zimmetler"],
  ["mesajlar", "Mesaj Gelen Kutusu"], ["arsiv", "Arşiv / QR"], ["sonuc", "Sonuç Analizi"],
  ["banka-aktarim", "Banka Mutabakatı"], ["asistan", "Yerel Asistan"],
  ["ayarlar", "Ayarlar"],
];
function renderBrandShell(first) {
  let shell = document.getElementById("brand-shell");
  if (!shell) {
    shell = document.createElement("aside");
    shell.id = "brand-shell";
    shell.className = "brand-shell";
    document.body.prepend(shell);
  }
  shell.innerHTML = `<a class="brand-logo" href="#/" aria-label="SAHAPRO SOLO ana sayfa"><span class="brand-symbol">${iconSvgFor("#/filo")}</span><span>SAHA<b>PRO</b><small>SOLO · MURATOĞLU HAFRİYAT</small></span></a><nav class="office-nav" aria-label="Modüller">${OFFICE_NAV.map(([route,label]) => `<button data-go="#/${route}" class="${route === first ? "on" : ""}" ${route === first ? 'aria-current="page"' : ""}>${iconSvgFor("#/"+route)}<span>${label}</span></button>`).join("")}</nav><div class="brand-local">Cihazda kayıt · Tek kullanıcı<br><span>Yedeklerinizi dışarıda saklayın.</span></div>`;
}

function renderNav(first) {
  const nav = qs("#bottomnav");
  nav.hidden = false;
  // Akıllı Asistan alt menüde (her ekranda, içeriği örtmez). Eski yüzen düğme kaldırıldı.
  qs("#ai-fab")?.remove();
  const cur = SECTION[first] || "daha";
  nav.innerHTML = NAV.map(
    (n) =>
      `<button aria-label="${n.t}" ${n.sec === cur ? 'aria-current="page"' : ""} class="${n.sec === cur ? "on" : ""}" data-go="${n.hash}"><span class="ic">${n.ic}</span>${n.t}</button>`,
  ).join("");
}

// ---- PIN kilidi (basit local UI lock — kriptografik güvenlik iddiası YOK) ----
function pinHash(pin) {
  let h = 5381;
  const s = "solo-" + pin;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return "h" + h.toString(36);
}
export { pinHash };
async function pinGate() {
  const stored = await db.metaGet("pin_hash");
  if (!stored) return true;
  if (sessionStorage.getItem("solo_unlocked") === "1") return true;
  return new Promise((resolve) => {
    const root = qs("#screen");
    qs("#bottomnav").hidden = true;
    if (qs("#ai-fab")) qs("#ai-fab").hidden = true;
    root.innerHTML = `
      <div style="padding:22vh 20px 0;text-align:center">
        <div style="font-size:44px;margin-bottom:6px">🔒</div>
        <div class="strong" style="font-size:18px;margin-bottom:2px">SAHAPRO SOLO</div>
        <div class="muted small" style="margin-bottom:20px">Devam etmek için PIN girin</div>
        <div class="field" style="max-width:220px;margin:0 auto 14px"><input type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" data-pin style="text-align:center;font-size:24px;letter-spacing:6px"></div>
        <button class="btn primary" style="min-width:180px" data-unlock>Aç</button>
        <div class="tiny muted" style="margin-top:16px">Bu yalnızca basit bir cihaz içi ekran kilididir.</div>
      </div>`;
    const inp = qs("[data-pin]", root);
    setTimeout(() => inp.focus(), 300);
    const tryUnlock = () => {
      if (pinHash(inp.value.trim()) === stored) {
        sessionStorage.setItem("solo_unlocked", "1");
        resolve(true);
      } else {
        toast("PIN hatalı", "err");
        inp.value = "";
        inp.focus();
      }
    };
    qs("[data-unlock]", root).addEventListener("click", tryUnlock);
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") tryUnlock();
    });
  });
}

// ---- Service Worker + güncelleme bildirimi ----
let updateRequested = false;
function showUpdateBar(reg, activated = false) {
  if (document.getElementById("update-bar")) return;
  const bar = document.createElement("div");
  bar.id = "update-bar";
  bar.style.cssText =
    "position:relative;margin:12px;z-index:40;background:#1d4ed8;color:#fff;border-radius:12px;padding:12px 14px;display:flex;gap:10px;align-items:center;box-shadow:0 6px 20px rgba(0,0,0,.35)";
  bar.innerHTML =
    '<span style="flex:1;font-size:14px">' + (activated ? 'Yeni sürüm etkin — hazır olduğunuzda yenileyin' : 'Yeni sürüm hazır') + '</span><button data-upd style="background:#fff;color:#1d4ed8;border:0;border-radius:8px;padding:8px 14px;font-weight:700">Güncelle</button><button data-x style="background:transparent;color:#fff;border:0;font-size:18px" aria-label="Kapat">✕</button>';
  // Bildirim normal akışta: açık formun Kaydet düğmesini örtmez.
  document.body.prepend(bar);
  bar.querySelector("[data-x]").onclick = () => bar.remove();
  bar.querySelector("[data-upd]").onclick = async () => {
    const button = bar.querySelector("[data-upd]"); if (button.disabled) return; button.disabled = true;
    try {
    const { confirmDialog } = await import("./ui.js");
    const result = await allowUpdate(document.querySelector("#screen"), () => confirmDialog("Güncellemeden önce", "Açık form, mesaj veya fotoğraf seçimi var. Henüz kaydedilmemiş önizleme ve ekler yenilemede kaybolabilir. Kaydetmek için Vazgeç'i seçin.", "Yine de yenile"));
    if (!result.allowed) { button.disabled = false; if (result.reason) toast(result.reason, "warn"); return; }
    updateRequested = true;
    const w = reg.waiting;
    if (w) w.postMessage({ type: "SKIP_WAITING" });
    else location.reload();
    } catch (e) { updateRequested = false; button.disabled = false; toast("Güncelleme başlatılamadı: " + (e.message || e), "err"); }
  };
}
async function requestPersist() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted()))
      await navigator.storage.persist();
  } catch (e) {
    /* desteklenmiyor */
  }
}
async function registerSW() {
  requestPersist();
  if (!("serviceWorker" in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register("./sw.js");
    if (reg.waiting && navigator.serviceWorker.controller) showUpdateBar(reg);
    reg.addEventListener("updatefound", () => {
      const sw = reg.installing;
      if (!sw) return;
      sw.addEventListener("statechange", () => {
        if (sw.state === "installed" && navigator.serviceWorker.controller) {
          showUpdateBar(reg);
        }
      });
    });
    // Uygulamaya her dönüşte (arka plandan öne gelince) ve 30 dakikada bir yeni sürüm aranır
    const check = () => reg.update().catch(() => {});
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); });
    setInterval(check, 30 * 60 * 1000);
    window.__swCheck = async () => { await reg.update(); return !!(reg.waiting || reg.installing); };
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (reloaded) return;
      if (updateRequested) { reloaded = true; location.reload(); }
      else showUpdateBar(reg, true);
    });
  } catch (e) {
    console.warn("SW", e);
  }
}

// ---- Çevrimdışı göstergesi ----
function bindOnline() {
  const upd = () => {
    document.body.dataset.online = navigator.onLine ? "1" : "0";
  };
  window.addEventListener("online", () => {
    upd();
    toast("Çevrimiçi", "ok");
  });
  window.addEventListener("offline", () => {
    upd();
    toast("Çevrimdışı — kayıtlar cihazda tutulur", "err");
  });
  upd();
}

// ---- Global tıklama delegasyonu ----
document.addEventListener("click", (ev) => {
  const g = ev.target.closest("[data-go]");
  if (g) {
    const control = ev.target.closest("button,input,select,textarea,a");
    if (control && control !== g) return;
    go(g.dataset.go);
    return;
  }
  const b = ev.target.closest('[data-act="back"]');
  if (b) {
    back();
    return;
  }
});

// ---- Boot ----
(async function boot() {
  try {
    await db.openDB();
    await db.ensureSeeded();
    trackUpdateEdits(document);
    registerSW();
    bindOnline();
    installFormAccessibility(document.body);
    // Yönetici kilidi (şoför telefonunda değil): açılışta şifre / parmak izi, boşta ve arka planda otomatik kilit
    if (!isDriverPhone()) {
      const sec = await import("./security.js");
      sec.watchIdle();
      if (!(await sec.gate())) return;
    }
    try { await (await import("./dump-fees.js")).seedOfficialDumps(db); } catch (e) { console.warn(e); }
    try { await (await import("./yard-core.js")).seedVehicleTypes(db); } catch (e) { console.warn(e); }
    await installRecordRefresh({db,context:()=>({root:qs("#screen"),parts:parseHash().parts}),reload:renderCurrent});
    window.addEventListener("hashchange", renderCurrent);
    await renderCurrent();
    if(!isDriverPhone()){startRemoteApproved();startLiveAccess();startCentralMirror();}
  } catch (e) {
    console.error(e);
    qs("#screen").innerHTML =
      `<div class="notice danger" style="margin-top:30px"><span>⛔</span><span>Uygulama başlatılamadı: ${esc(e.message || e)}. Sayfayı yenileyin; verileriniz cihazda güvendedir.</span></div>`;
  }
})();

const ICON_PATHS = {
  settings: "M4 6h16M4 12h16M4 18h16M8 3v6M16 9v6M9 15v6",
  search: "M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14M15 15l6 6",
  home: "M3 11 12 3l9 8M5 9v12h14V9M9 21v-7h6v7",
  work: "M5 4h14v16H5zM8 8h8M8 12h5M8 16h7",
  document: "M5 3h10l4 4v14H5zM15 3v5h4M8 12h8M8 16h6",
  finance: "M3 8 12 3l9 5M4 9h16M6 10v8M10 10v8M14 10v8M18 10v8M3 21h18",
  more: "M4 4h5v5H4zM15 4h5v5h-5zM4 15h5v5H4zM15 15h5v5h-5z",
  vehicle: "M3 6h11v11H3zM14 10h4l3 4v3h-7M6 17v3M18 17v3M5 20h3M17 20h3",
  fuel: "M4 3h9v18H4zM6 6h5v4H6zM13 12h3v5a2 2 0 0 0 4 0V8l-3-3",
  people:
    "M8 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8M2 21v-3a6 6 0 0 1 12 0v3M17 4a3 3 0 1 1 0 6M17 14a5 5 0 0 1 5 5v2",
  chart: "M3 3v18h18M7 17V9M12 17V5M17 17v-7",
  assistant: "M4 5h16v11H9l-5 4zM8 10h.01M12 10h.01M16 10h.01",
};
function iconSvgFor(href = "") {
  const route = href.split("/")[1]?.split("?")[0] || "";
  const key =
    route === "ayarlar"
      ? "settings"
      : route === "ara" ? "search" : route === "akilli-asistan" ? "assistant" : route === ""
      ? "home"
      : route === "daha"
        ? "more"
        : ["finans", "kasa", "hakedis", "cari", "fiyat", "gider"].includes(
              route,
            )
          ? "finance"
          : ["filo", "bakim"].includes(route)
            ? "vehicle"
            : ["yakit", "depo"].includes(route)
              ? "fuel"
              : ["personel", "musteriler", "taseron"].includes(route)
                ? "people"
                : ["raporlar", "yonetici"].includes(route)
                  ? "chart"
                  : route === "isler"
                    ? "work"
                    : "document";
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON_PATHS[key]}"/></svg>`;
}
function professionalIcons(root) {
  if (!root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    if (n.parentElement?.closest("script,style,input,textarea,select,canvas,pre,code,[data-record-source],[data-record-note]"))
      continue;
    const clean = n.textContent
      .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "")
      .trim();
    if (clean !== n.textContent.trim()) {
      const parent = n.parentElement;
      n.textContent = clean;
      if (parent.classList.contains("ic") || parent.classList.contains("li-ic"))
        parent.innerHTML = iconSvgFor(
          parent.closest("[data-go]")?.dataset.go || "",
        );
    }
  }
  for (const el of root.querySelectorAll(".iconbtn[data-go]"))
    if (!el.querySelector("svg")) el.innerHTML = iconSvgFor(el.dataset.go);
  for (const el of root.querySelectorAll(".ic"))
    if (!el.querySelector("svg"))
      el.innerHTML = iconSvgFor(el.closest("[data-go]")?.dataset.go || "");
}
window.addEventListener("unhandledrejection", (e) => {
  console.error(e.reason);
  toast(e.reason?.message || "İşlem tamamlanamadı", "err");
});
