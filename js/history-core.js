import {freeWorkSnapshot} from './free-work-core.js';
import {includedLoadingSnapshot} from './included-loading-core.js';
import {applyYard} from './yard-core.js';
import {applyJob,isIncluded,checkDeal,DEAL_SEFER,DEAL_EXTRA} from './job-core.js';
import {tankTimeline} from './tank-timeline.js';
import {canonicalVehicleType} from "./vehicle-type-core.js";
// Structured historical import only. No guessing of WhatsApp prose, prices or VAT.
import { FIELD_METADATA } from "./business.js";
import {
  newRecord,
  isActive,
  normKey,
  WORK_TYPES,
  WORK_UNITS,
  calcHakedisLine,
  todayStr,
} from "./core.js";
export const HISTORY_FORMAT = "SAHAPRO_HISTORY_V1";
export const HISTORY_REVIEW_NOTES_MAX = 2000;
export const HISTORY_STORES = [
  "customers",
  "sites",
  "vehicles",
  "personnel",
  "dump_sites",
  "quarries",
  "work_records",
  "fuel_records",
  "pending_fuel_records",
  "fuel_tank_movements",
];
const text = (v) => (typeof v === "string" ? v.trim() : "");
const key = (v) => normKey(text(v)).replace(/[^a-z0-9çğıöşü]/g, "");
export function validHistoryDate(v, today = todayStr()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v || "")) return false;
  const d = new Date(v + "T12:00:00Z");
  return (
    Number.isFinite(d.getTime()) &&
    d.toISOString().slice(0, 10) === v &&
    v <= today
  );
}
export function readHistoryPackage(value) {
  const p =
    typeof value === "string"
      ? JSON.parse(value.replace(/^\uFEFF/, ""))
      : value;
  if (
    !p ||
    p.format !== HISTORY_FORMAT ||
    !Array.isArray(p.rows) ||
    !p.rows.length ||
    p.rows.length > 1000
  )
    throw Error("SAHAPRO geçmiş aktarım dosyası gerekli (1–1000 satır).");
  const ids = new Set();
  const rows = p.rows.map((r, i) => {
    if (
      !r ||
      !["work", "fuel"].includes(r.kind) ||
      !text(r.row_id) ||
      text(r.row_id).length > 120 ||
      ids.has(r.row_id)
    )
      throw Error(`Satır ${i + 1}: tür veya tekil satır numarası geçersiz.`);
    ids.add(r.row_id);
    for (const k of [
      "customer",
      "site",
      "vehicle",
      "personnel",
      "dump_site",
      "dump_area",
      "quarry",
    ])
      if (r[k] != null && (typeof r[k] !== "string" || r[k].length > 200))
        throw Error(`Satır ${i + 1}: kart adı geçersiz veya çok uzun.`);
    for (const k of ["description", "raw_message"])
      if (r[k] != null && (typeof r[k] !== "string" || r[k].length > 20000))
        throw Error(`Satır ${i + 1}: açıklama veya mesaj geçersiz/çok uzun.`);
    if (
      Object.hasOwn(r, "review_notes") &&
      (typeof r.review_notes !== "string" ||
        r.review_notes.length > HISTORY_REVIEW_NOTES_MAX)
    )
      throw Error(`Satır ${i + 1}: aktarım kontrol notu metin olmalı ve ${HISTORY_REVIEW_NOTES_MAX} karakteri aşmamalı.`);
    if (r.settlement_status !== "unbilled_unpaid")
      throw Error(
        `Satır ${i + 1}: yalnız hakedişe alınmamış ve ödenmemiş kayıtlar desteklenir.`,
      );
    if (Object.hasOwn(r,'contract_included') || (Object.hasOwn(r,'contract_revision')&&!r.contract_priced)) {
      if (r.kind!=='work' || r.contract_included!==true || !text(r.site) ||
          typeof r.contract_revision!=='string' || !Number.isFinite(Date.parse(r.contract_revision)) ||
          new Date(r.contract_revision).toISOString()!==r.contract_revision ||
          (r.unit_price!=null && r.unit_price!==''))
        throw Error('Sözleşmeye dahil iş için şantiye, sözleşme sürümü ve fiyatsız kapsam onayı gerekli.');
    }
    if(Object.hasOwn(r,'contract_priced')||Object.hasOwn(r,'contract_extra')){if(r.kind!=='work'||r.contract_priced!==true||typeof r.contract_extra!=='boolean'||!text(r.site)||typeof r.contract_revision!=='string'||!Number.isFinite(Date.parse(r.contract_revision))||new Date(r.contract_revision).toISOString()!==r.contract_revision||r.contract_included||r.internal_work||r.no_charge||r.included_loading||r.unit_price!=null||r.kdv_rate!=null||r.kdv_included!=null)throw Error('Sözleşme fiyatı için güncel şantiye sürümü ve ana/ek iş kapsamı gerekli.');}
    if(Object.hasOwn(r,'included_loading')||Object.hasOwn(r,'included_transport_source')){if(r.kind!=='work'||r.included_loading!==true||r.work_type!=='Yükleme'||r.quantity!==1||r.unit!=='Adet'||!text(r.included_transport_source)||r.included_transport_source.length>120||r.unit_price!=null||r.kdv_rate!=null||r.kdv_included!=null||r.contract_included||r.internal_work||r.yard_receipt)throw Error('Dahil yükleme yalnız ayrı ücret ve saat/sefer belirtmeyen tek çalışma kaydı olabilir.');}
    for(const k of ['internal_work','yard_receipt'])if(Object.hasOwn(r,k)&&(r.kind!=='work'||r[k]!==true))throw Error('İç iş/depo kabul işareti yalnız açıkça onaylanmış işte kullanılabilir.');
    if(r.yard_receipt&&(!r.internal_work||r.unit!=='Sefer'||!text(r.material)||!text(r.dump_site)))throw Error('Depo kabulü için iç iş, malzeme, sefer ve kendi depo sahası gerekli.');
    if(Object.hasOwn(r,'no_charge')&&(r.kind!=='work'||r.no_charge!==true||!WORK_TYPES.includes(r.work_type)||!WORK_UNITS.includes(r.unit)||typeof r.quantity!=='number'||!Number.isFinite(r.quantity)||r.quantity<=0||r.quantity>1e6||(r.unit==='Sefer'&&!Number.isInteger(r.quantity))||r.unit_price!=null||r.kdv_rate!=null||r.kdv_included!=null||r.contract_included||r.internal_work||r.included_loading))throw Error('Bedelsiz iş yalnız açık onayla, ayrı fiyat ve KDV eklenmeden kaydedilir.');
    if(Object.hasOwn(r,'tonnage')||Object.hasOwn(r,'tonnage_scope')){if(r.kind!=='work'||!FIELD_METADATA.dump_area.applies_to.includes(r.work_type)||typeof r.tonnage!=='number'||!Number.isFinite(r.tonnage)||r.tonnage<=0||r.tonnage>1e6||!['total','per_trip'].includes(r.tonnage_scope)||r.unit!=='Sefer')throw Error('Tonaj yalnız nakliye seferinde açık toplam/sefer kapsamıyla kaydedilir.');}
    if(Object.hasOwn(r,'dump_area')&&(r.kind!=='work'||typeof r.dump_area!=='string'||!text(r.dump_area)||r.dump_area.length>200||text(r.dump_site)||!FIELD_METADATA.dump_area.applies_to.includes(r.work_type)))throw Error('Metin varış yeri yalnız nakliye işinde, saha kartıyla çelişmeden kullanılabilir.');
    // Allowlist, excluding executable content, IDs, financial locks and arbitrary backup fields.
    const fields = [
      "row_id",
      "kind",
      "date",
      "customer",
      "site",
      "vehicle",
      "vehicle_type",
      "personnel",
      "work_type",
      "quantity",
      "unit",
      "tonnage",
      "tonnage_scope",
      "no_charge",
      "material",
      "dump_site",
      "dump_area",
      "quarry",
      "description",
      "review_notes",
      "included_loading",
      "included_transport_source",
      "internal_work",
      "yard_receipt",
      "contract_priced",
      "contract_extra",
      "contract_included",
      "contract_revision",
      "unit_price",
      "kdv_rate",
      "kdv_included",
      "liters",
      "fuel_source",
      "raw_message",
      "settlement_status",
      "transport_group_key",
      "transport_total",
    ];
    return Object.fromEntries(
      fields.filter((k) => Object.hasOwn(r, k)).map((k) => [k, r[k]]),
    );
  });
  return { format: HISTORY_FORMAT, title: text(p.title).slice(0, 150), rows };
}
export function initialHistoryChoices(p) {
  return p.rows.map((r) => ({
    include: r.kind === "work",
    row: { ...r },
    refs: {},
    tank_confirmed: false,
    unpriced_confirmed: false,
  }));
}
export function historyWorkKey(r) {
  return JSON.stringify([
    r.date,
    r.customer_id || "",
    r.site_id || "",
    r.vehicle_id || "",
    r.personnel_id || "",
    r.work_type,
    r.material || "",
    Number(r.quantity),
    r.unit,
    r.dump_site_id || r.dump_area || "",
    r.quarry_id || r.quarry || "",
  ]);
}
export function historyFuelKey(r) {
  return JSON.stringify([
    r.date,
    r.vehicle_id,
    r.personnel_id || "",
    Number(r.liters),
    r.fuel_source,
  ]);
}
export function prepareHistory(
  p,
  choices,
  data,
  { today = todayStr(), allowNew = false, allowNegativeTank = false } = {},
) {
  const writes = Object.fromEntries(HISTORY_STORES.map((s) => [s, []]));
  const groupIds = new Map();
  const findings = [],
    newCards = [],
    sourceSeen = new Set(),
    workSeen = new Set(),
    fuelSeen = new Set();
  for (const s of ["work_records", "fuel_records", "pending_fuel_records"])
    for (const r of data[s] || []) {
      // Deleted imported rows remain tombstones: importing again must not resurrect them.
      if (r.history_source?.row_id && r.history_source?.original_row)
        sourceSeen.add(r.history_source.row_id);
      if (isActive(r)&&!(s==='pending_fuel_records'&&r.reconciliation_status==='cancelled'))
        (s === "work_records" ? workSeen : fuelSeen).add(
          s === "work_records" ? historyWorkKey(r) : historyFuelKey(r),
        );
    }
  const registry = Object.fromEntries(
    [
      "customers",
      "sites",
      "vehicles",
      "personnel",
      "dump_sites",
      "quarries",
    ].map((s) => [s, (data[s] || []).filter((r) => isActive(r)).slice()]),
  );
  function resolve(store, label, choice, field, extra = {}) {
    const value = text(label),
      selected = choice.refs?.[field];
    if (!value && !selected) return null;
    const scope = registry[store].filter(
      (r) => store !== "sites" || r.customer_id === extra.customer_id,
    );
    if (selected && selected !== "new") {
      const found = scope.find((r) => r.id === selected);
      if (!found)
        throw Error("Seçilen kart bulunamadı veya sahibi yanlış: " + field);
      return found.id;
    }
    const found = scope.filter((r) => key(r.name) === key(value));
    if (found.length > 1)
      throw Error("Aynı adlı birden fazla kart var; kartı seçin: " + value);
    if (found.length) return found[0].id;
    if (!value) throw Error("Yeni kart adı boş olamaz.");
    if (!allowNew)
      throw Error("Eksik kart için yeni kart onayı gerekli: " + value);
    const r = newRecord({ name: value, ...extra, active: true });
    registry[store].push(r);
    writes[store].push(r);
    newCards.push({ store, id: r.id, name: r.name });
    return r.id;
  }
  for (const [i, original] of p.rows.entries()) {
    const c = choices[i] || {},
      r = c.row || original;
    const f = {
      index: i,
      selected: !!c.include,
      errors: [],
      warnings: [],
      duplicate: false,
    };
    findings.push(f);
    if (!c.include) continue;
    const src = original.row_id;
    if (sourceSeen.has(src)) {
      f.duplicate = true;
      f.errors.push("Bu kaynak satırı daha önce aktarıldı.");
      continue;
    }
    try {
      if (r.kind !== original.kind || r.row_id !== original.row_id)
        throw Error("Kaynak satır türü veya numarası değiştirilemez.");
      if (
        original.transport_group_key &&
        (r.transport_group_key !== original.transport_group_key ||
          r.transport_total !== original.transport_total)
      )
        throw Error("Döküm grubu ve kaynak toplamı değiştirilemez.");
      if (!validHistoryDate(r.date, today))
        throw Error(
          "Gerçek geçmiş tarih gerekli; gelecekteki veya geçersiz tarih kabul edilmez.",
        );
      if (r.settlement_status !== "unbilled_unpaid")
        throw Error("Ödenmiş/hakedişe alınmış iş bu ekrandan aktarılmaz.");
      const vehicle_id = resolve("vehicles", r.vehicle, c, "vehicle_id", {
        type: canonicalVehicleType(r.vehicle_type) || r.vehicle_type || "Araç/Makine",
      });
      if (!vehicle_id) throw Error("Araç/makine seçin.");
      const personnel_id = resolve("personnel", r.personnel, c, "personnel_id");
      const fields = {
        date: r.date,
        vehicle_id,
        personnel_id,
        description: text(r.description),
        raw_message: text(original.raw_message),
        history_source: {
          row_id: original.row_id,
          // Review notes are source evidence only, never operational/customer text.
          original_row: original,
          imported_at: new Date().toISOString(),
          settlement_status: "unbilled_unpaid",
        },
      };
      if (r.kind === "work") {
        const customer_id = resolve("customers", r.customer, c, "customer_id");
        if (!customer_id) throw Error("Müşteri gerekli.");
        const site_id = resolve("sites", r.site, c, "site_id", { customer_id });
        if (!WORK_TYPES.includes(r.work_type) || !WORK_UNITS.includes(r.unit))
          throw Error("Geçerli iş türü ve birim seçin.");
        const qty = Number(r.quantity);
        if (
          !Number.isFinite(qty) ||
          qty <= 0 ||
          (r.unit === "Sefer" && !Number.isInteger(qty))
        )
          throw Error("Pozitif miktar gerekli; sefer tam sayı olmalı.");
        if (
          (text(r.dump_site) || c.refs?.dump_site_id) &&
          !FIELD_METADATA.dump_area.applies_to.includes(r.work_type)&&!(r.yard_receipt&&r.work_type==='Diğer')
        )
          throw Error("Bu iş türünde döküm sahası kullanılmaz.");
        if (
          (text(r.quarry) || c.refs?.quarry_id) &&
          !FIELD_METADATA.quarry.applies_to.includes(r.work_type)
        )
          throw Error("Bu iş türünde malzeme ocağı kullanılmaz.");
        const dump_site_id = resolve(
            "dump_sites",
            r.dump_site,
            c,
            "dump_site_id",
          ),
          quarry_id = resolve("quarries", r.quarry, c, "quarry_id");
        if (
          r.transport_group_key &&
          (typeof r.transport_group_key !== "string" ||
            r.transport_group_key !== r.row_id.replace(/-\d+$/, "") ||
            !r.transport_group_key.startsWith("inbox-") ||
            r.unit !== "Sefer" ||
            !Number.isInteger(r.transport_total) ||
            r.transport_total <= 0)
        )
          throw Error("Döküm grubu kaynağı veya toplamı geçersiz.");
        const w = {
          ...fields,
          customer_id,
          site_id,
          contractor_id: registry.vehicles.find(v=>v.id===vehicle_id)?.contractor_id || null,
          work_type: r.work_type,
          quantity: qty,
          unit: r.unit,
          material: text(r.material),
          dump_site_id,
          quarry_id,
          dump_area:
            registry.dump_sites.find((d) => d.id === dump_site_id)?.name || text(r.dump_area),
          quarry: registry.quarries.find((d) => d.id === quarry_id)?.name || "",
          slip_status: "Fiş Yok",
          price_snapshot: null,
        };
        if(r.tonnage!=null){w.tonnage=r.tonnage;w.tonnage_scope=r.tonnage_scope;}
        if (r.transport_group_key) {
          if (!groupIds.has(r.transport_group_key))
            groupIds.set(r.transport_group_key, newRecord().id);
          w.transport_group_id = groupIds.get(r.transport_group_key);
        }
        if(r.no_charge===true){w.no_charge=true;w.price_snapshot=freeWorkSnapshot();}
        else if(r.included_loading===true){
          const parents=(data.work_records||[]).filter(x=>isActive(x)&&x.history_source?.row_id===r.included_transport_source&&x.date===r.date&&x.customer_id===customer_id&&x.unit==='Sefer'&&Number(x.quantity)>0);
          if(parents.length!==1)throw Error('Dahil yüklemenin kayıtlı nakliyesi tek ve aynı tarih/müşteriye ait olmalı.');
          if((data.work_records||[]).some(x=>isActive(x)&&x.included_loading===true&&x.date===r.date&&x.customer_id===customer_id&&x.personnel_id===personnel_id&&x.vehicle_id===vehicle_id))throw Error('Bu personel/makine için dahil yükleme zaten kayıtlı; ikinci satır yazılmaz.');
          w.included_loading=true;w.included_in_work_id=parents[0].id;w.included_transport_source=r.included_transport_source;w.price_snapshot=includedLoadingSnapshot();
        } else if(r.internal_work===true){
          const customer=(data.customers||[]).find(c=>c.id===customer_id&&isActive(c)&&c.active!==false&&c.internal===true);
          if(!customer||r.contract_included||(r.unit_price!=null&&r.unit_price!==''&&Number(r.unit_price)!==0))throw Error('İç iş yalnız mevcut iç iş müşterisinde, satış bedeli olmadan aktarılır.');
          if(r.yard_receipt){
            const yard=(data.dump_sites||[]).find(x=>x.id===dump_site_id&&isActive(x)&&x.active!==false&&x.own_yard===true);
            if(!yard)throw Error('Malzeme kabulü yalnız kendi depo sahasına yapılabilir.');
            w.yard_receipt=true;
          }
          const applied=applyYard(data,w);if(applied.price_snapshot?.price_source!=='İç iş (kendi depo)')throw Error('İç iş kartı eşleşmedi');Object.assign(w,applied);
        } else if(r.contract_priced===true){
          const site=(data.sites||[]).find(s=>s.id===site_id&&isActive(s));
          if(!site||site.active===false||site.updated_at!==r.contract_revision||site.customer_id!==customer_id||site.deal?.basis!=='Sefer'||checkDeal(site.deal))throw Error('Sefer sözleşmesi veya şantiye değişmiş; güncel kapsamı kontrol edin.');
          if(!r.contract_extra&&r.unit!=='Sefer')throw Error('Ana sefer sözleşmesi yalnız sefer biriminde uygulanır.');
          const applied=applyJob(data,w,{extra:r.contract_extra});
          if(applied.job_extra!==r.contract_extra||applied.price_snapshot?.price_source!==(r.contract_extra?DEAL_EXTRA:DEAL_SEFER)||!(applied.price_snapshot.amount>0))throw Error('Onaylanan sözleşme ana/ek iş fiyatı tek olarak bulunamadı.');
          Object.assign(w,applied);
        } else if (r.contract_included===true) {
          const site=(data.sites||[]).find(s=>s.id===site_id&&isActive(s));
          if (!site || site.active===false || site.updated_at!==r.contract_revision ||
              site.customer_id!==customer_id || site.deal?.basis!=='Götürü' || checkDeal(site.deal))
            throw Error('Sözleşme veya şantiye değişmiş; güncel kapsamı yeniden kontrol edin.');
          const applied=applyJob(data,w);
          if (!isIncluded(applied) || applied.job_extra!==false)
            throw Error('Bu tarihte açık ve kapsamına dahil götürü sözleşme bulunamadı.');
          Object.assign(w,applied);
        } else if (r.unit_price != null && r.unit_price !== "") {
          if (
            !Number.isFinite(Number(r.unit_price)) ||
            Number(r.unit_price) < 0
          )
            throw Error("Fiyat geçersiz.");
          if (
            r.kdv_rate == null ||
            r.kdv_rate === "" ||
            !Number.isFinite(Number(r.kdv_rate)) ||
            Number(r.kdv_rate) < 0 ||
            Number(r.kdv_rate) > 100 ||
            typeof r.kdv_included !== "boolean"
          )
            throw Error(
              "Geçmiş fiyat için KDV oranı ve dahil/hariç bilgisi gerekli.",
            );
          const line = calcHakedisLine({
            quantity: qty,
            unit_price: Number(r.unit_price),
            kdv_rate: Number(r.kdv_rate),
            kdv_included: r.kdv_included,
          });
          w.price_snapshot = {
            unit_price: Number(r.unit_price),
            kdv_rate: Number(r.kdv_rate),
            kdv_included: r.kdv_included,
            amount: line.amount,
            kdv: line.kdv,
            total: line.total,
            price_source: "Manuel",
            price_scope: "Geçmiş iş aktarımı",
            snapshot_at: new Date().toISOString(),
            locked: false,
          };
        } else {
          if (!c.unpriced_confirmed)
            throw Error(
              "Fiyatı bilinmeyen iş için fiyat bekliyor onayını seçin.",
            );
          f.warnings.push("Fiyat bekliyor; bugünkü liste uygulanmadı.");
        }
        const signature = historyWorkKey(w);
        if (workSeen.has(signature)) {
          f.duplicate = true;
          throw Error("Aynı tarih, sahip ve miktarda iş var; olası mükerrer.");
        }
        workSeen.add(signature);
        writes.work_records.push(newRecord(w));
      } else {
        if (r.fuel_source !== "Depo Tankı")
          throw Error(
            "Bu sürümde geçmiş yakıt için yalnız Depo Tankı desteklenir.",
          );
        const liters = Number(r.liters);
        if (!Number.isFinite(liters) || liters <= 0)
          throw Error("Pozitif litre gerekli.");
        if (!c.tank_confirmed)
          throw Error(
            "Bu yakıtın mevcut stokta henüz düşülmediğini ve geçmiş tank başlangıcını doğrulayın.",
          );
        const fuel = newRecord({
          ...fields,
          liters,
          fuel_source: "Depo Tankı",
          receipt: "Hayır",
          customer_billable: false,
          event_id: newRecord().id,
        });
        const signature = historyFuelKey(fuel);
        if (fuelSeen.has(signature)) {
          f.duplicate = true;
          throw Error(
            "Aynı tarih, araç ve litreyle yakıt var; olası mükerrer.",
          );
        }
        fuelSeen.add(signature);
        const move = newRecord({
          ...fields,
          move_type: "ÇIKIŞ",
          liters,
          event_id: fuel.event_id,
          fuel_record_id: fuel.id,
        });
        fuel.tank_movement_id = move.id;
        writes.fuel_records.push(fuel);
        writes.fuel_tank_movements.push(move);
      }
      sourceSeen.add(src);
    } catch (e) {
      f.errors.push(e.message);
    }
  }
  if (writes.fuel_tank_movements.length) {
    if (allowNegativeTank === true) {
      const timeline=tankTimeline([...(data.fuel_tank_movements||[]),...writes.fuel_tank_movements]);
      for(const f of findings.filter(f=>f.selected&&p.rows[f.index].kind==='fuel')){
        if(timeline.invalid.length)f.errors.push('Depo geçmişinde geçersiz tarih, litre veya hareket var; eksi bakiye onayı bozuk kaydı kabul etmez.');
        else if(timeline.firstDeficit)f.warnings.push('Eksi depo bakiyesi kullanıcı tarafından bu paket için onaylandı; gerçek eksik girişler ayrıca tamamlanmalı.');
      }
    } else {
      const timeline = [
        ...(data.fuel_tank_movements || []).filter(isActive),
        ...writes.fuel_tank_movements,
      ].sort(
        (a, b) =>
          a.date.localeCompare(b.date) || (a.move_type === "GİRİŞ" ? -1 : 1),
      );
      let stock = 0,
        bad = false;
      for (const m of timeline) {
        if (
          !validHistoryDate(m.date, "9999-12-31") ||
          !Number.isFinite(Number(m.liters)) ||
          Number(m.liters) < 0
        ) {
          bad = true;
          break;
        }
        stock += (m.move_type === "GİRİŞ" ? 1 : -1) * Number(m.liters);
        if (stock < -0.000001) {
          bad = true;
          break;
        }
      }
      if (bad)
        for (const f of findings.filter(
          (f) => f.selected && p.rows[f.index].kind === "fuel",
        ))
          f.errors.push(
            "Tarih sıralı tank dengesi yetersiz. Eski yakıtı düşmeden önce gerçek geçmiş başlangıç/giriş kayıtlarını doğrulayın.",
          );
    }
  }
  for (const group of new Set(
    p.rows.map((r) => r.transport_group_key).filter(Boolean),
  )) {
    const indexes = p.rows
        .map((r, i) => (r.transport_group_key === group ? i : -1))
        .filter((i) => i >= 0),
      selected = indexes.filter((i) => choices[i]?.include);
    if (!selected.length) continue;
    const sum = selected.reduce(
        (n, i) => n + Number(choices[i]?.row?.quantity || 0),
        0,
      ),
      total = p.rows[indexes[0]].transport_total;
    const owners = writes.work_records.filter(
      (w) => w.transport_group_id === groupIds.get(group),
    );
    if (
      selected.length !== indexes.length ||
      sum !== total ||
      new Set(
        owners.map((w) =>
          JSON.stringify([w.customer_id, w.site_id, w.date, w.work_type]),
        ),
      ).size > 1
    )
      for (const i of selected)
        findings[i].errors.push(
          "Döküm dağılımı tüm satırlarıyla, aynı müşteri/iş ve toplam seferle uyumlu aktarılmalı.",
        );
  }
  const selected = findings.filter((f) => f.selected),
    errors = selected.flatMap((f) =>
      f.errors.map((e) => `Satır ${f.index + 1}: ${e}`),
    );
  return {
    writes,
    findings,
    newCards,
    errors,
    selected: selected.length,
    ready: selected.length > 0 && !errors.length,
  };
}
