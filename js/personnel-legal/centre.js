import {
  active,
  effectiveLeave,
  kindName,
  addDay,
  leaveLedger,
} from "./workflow.js";
import { weeklyOvertime, legalDate } from "./core.js";
import { payrollBalance } from "../enterprise-core.js";
import { dayGrid } from "../payroll-core.js";
import { todayStr, uuid, fmtTL } from "../core.js";

export const decisions = {
  taslak: "Talep",
  onayli: "Plan onaylandı",
  fiili: "Fiilî kullanım",
  ret: "Reddedildi",
  iptal: "İptal edildi",
  donus: "İşe dönüldü",
};
export const types = {
  annual: "Yıllık ücretli izin talep ve onay formu",
  register: "Yıllık izin kayıt belgesi",
  excuse: "Mazeret izin formu",
  unpaid: "Ücretsiz izin talep ve onay formu",
  advance: "Personel avans belgesi",
  payment: "Personel ödeme bilgi belgesi",
  slip: "Ücret hesap pusulası",
  account: "Personel cari hesap ekstresi",
  attendance: "Aylık puantaj cetveli",
  overtime: "Fazla çalışma kayıt belgesi",
  consent: "Fazla çalışma onay belgesi",
  assignment: "Geçici şantiye görevlendirme belgesi",
  vehicle: "Araç teslim ve iade formu",
  machine: "İş makinesi teslim formu",
  equipment: "Ekipman zimmet formu",
  ppe: "KKD teslim formu",
  training: "İSG eğitim kayıt belgesi",
  defence: "Personel savunma talep yazısı",
  incident: "Olay ve hasar tespit tutanağı",
  contract: "İş sözleşmesi taslağı",
  service: "Çalışma belgesi",
  folder: "Personel özlük dosyası belge listesi",
};
export const thermal = ["excuse", "advance", "payment"];
export const equipment = [
  "Baret",
  "İş ayakkabısı",
  "Reflektörlü yelek",
  "Koruyucu gözlük",
  "Eldiven",
  "Kulak koruyucu",
  "Diğer",
];
export const qualifications = [
  "Ehliyet",
  "SRC",
  "Psikoteknik",
  "Operatörlük",
  "Mesleki yeterlilik",
  "İSG eğitimi",
  "Sağlık uygunluğu",
  "Şantiye giriş belgesi",
];
export const extraFields = {
  slip: [
    "Muhasebe bordro referansı",
    "Ödeme günü",
    "Normal ücret",
    "Prim ve ikramiye",
    "Fazla çalışma",
    "Hafta tatili ücreti",
    "Genel tatil ücreti",
    "Yol ve yemek",
    "Harcırah",
    "Diğer ekler",
    "Vergi",
    "SGK ve işsizlik",
    "Avans mahsubu",
    "Diğer kesintiler",
    "Net ödenen",
  ],
  incident: [
    "Olay yeri ve saati",
    "Gözlem ve maddi bulgular",
    "Tanıklar ve ekler",
    "Alınan önlemler",
  ],
  defence: [
    "Somut iddia ve olay tarihi",
    "Tebliğ tarihi",
    "Yanıt süresi ve teslim yeri",
  ],
  contract: [
    "İşyeri ve görev",
    "Süre ve başlangıç",
    "Çalışma ve dinlenme düzeni",
    "Ücret, yan haklar ve ödeme dönemi",
    "İzin ve diğer koşullar",
  ],
  training: [
    "Eğitim türü (işe başlama, ilk temel, tekrar, diğer)",
    "Konu ve içerik",
    "Genel konular ve süre",
    "Sağlık konuları ve süre",
    "Teknik konular ve süre",
    "İşe ve işyerine özgü riskler ve süre",
    "İşyerinin tehlike sınıfı",
    "Eğitimin şekli (yüz yüze veya uzaktan) ve tarihleri",
    "Eğitici adı ve unvanı",
    "Eğitimi veren işyeri veya dış kurum",
    "Eğitim yeri",
    "Süre ve yöntem",
    "Katılım ve değerlendirme",
  ],
  consent: ["Kapsam ve çalışma koşulları"],
  assignment: ["Ulaşım ve saha koşulları"],
};
const owned = (d, k, p) =>
  (d[k] || []).filter(
    (r) =>
      active(r) &&
      (k === "izin_kayitlari" || k === "puantaj_kayitlari"
        ? r.personelId
        : r.personnel_id) === p.id,
  );
const named = (d, k, id) => (d[k] || []).find((r) => r.id === id)?.name || "—";
export function dossier(d, p) {
  const docs = (d.documents || []).filter(
    (r) =>
      active(r) &&
      r.owner_type === "personnel" &&
      r.owner_id === p.id &&
      (!r.personnel_id || r.personnel_id === p.id),
  );
  const cancelled = new Set(docs.map((r) => r.voids).filter(Boolean));
  return docs.filter((r) => !r.voids && !cancelled.has(r.id));
}
export function readiness(d, p, today = todayStr()) {
  const role = (p.role || "").toLocaleLowerCase("tr"),
    required = ["İSG eğitimi", "Sağlık uygunluğu"];
  if (/şoför|sürücü|kamyon/.test(role))
    required.push("Ehliyet", "SRC", "Psikoteknik");
  if (/operatör|vinç/.test(role))
    required.push("Operatörlük", "Mesleki yeterlilik");
  const docs = dossier(d, p);
  return [
    ...new Set([
      ...required,
      ...docs.filter((r) => r.expiry_date).map((r) => r.category),
    ]),
  ].map((category) => {
    const records = docs.filter(
      (r) =>
        r.category === category &&
        (!r.valid_from || r.valid_from <= today) &&
        (!r.date || r.date <= today),
    );
    const expiry = records
      .map((r) => r.expiry_date)
      .filter(Boolean)
      .sort()
      .at(-1);
    let state = !records.length
      ? "Eksik"
      : !expiry
        ? "Süre doğrulanmadı"
        : expiry < today
          ? "Süresi doldu"
          : expiry <= addDay(today, 30)
            ? "Yaklaşıyor"
            : "Tarih geçerli";
    if (expiry)
      try {
        legalDate(expiry);
      } catch {
        state = "Süre doğrulanmadı";
      }
    return { category, state, expiry };
  });
}
export function overview(d, today = todayStr()) {
  const people = (d.personnel || []).filter((p) => !p.deleted_at),
    working = people.filter(active);
  const ids = new Set(working.map((p) => p.id));
  const leaves = (d.izin_kayitlari || []).filter(
    (l) => ids.has(l.personelId) && effectiveLeave(l),
  );
  const current = leaves.filter(
    (l) => l.baslangicTarihi <= today && l.bitisTarihi >= today,
  );
  const warnings = working.flatMap((p) =>
    readiness(d, p, today)
      .filter((x) => x.state !== "Tarih geçerli")
      .map((x) => ({ ...x, p })),
  );
  const due = working.filter(
    (p) => payrollBalance(d.payroll_entries || [], p.id) > 0,
  );
  const advances = working.filter(
    (p) =>
      payrollBalance(d.payroll_entries || [], p.id) < 0 ||
      (d.personnel_events || []).some(
        (x) =>
          active(x) &&
          x.personnel_id === p.id &&
          x.event_type === "Avans" &&
          x.date?.slice(0, 7) === today.slice(0, 7),
      ),
  );
  return {
    warnings,
    due,
    advances,
    stats: [
      ["Toplam", people.length],
      ["Aktif", working.length],
      ["İzinli", current.filter((l) => l.izinTuru !== "rapor").length],
      ["Raporlu", current.filter((l) => l.izinTuru === "rapor").length],
      [
        "Bugün görev",
        (d.shift_assignments || []).filter(
          (r) =>
            active(r) &&
            ids.has(r.personnel_id) &&
            r.date === today &&
            r.status !== "İptal",
        ).length,
      ],
      [
        "30 günde izin",
        leaves.filter(
          (l) =>
            l.baslangicTarihi > today && l.baslangicTarihi <= addDay(today, 30),
        ).length,
      ],
      ["Ödenecek bakiye", due.length],
      ["Belge uyarısı", warnings.filter((x) => x.state !== "Eksik").length],
      ["Eksik belge", warnings.filter((x) => x.state === "Eksik").length],
    ],
  };
}
const kinds = { annual: "yillik", excuse: "mazeret", unpaid: "ucretsiz" };
export function sources(d, p, key, period) {
  if (Object.hasOwn(kinds, key))
    return owned(d, "izin_kayitlari", p).filter(
      (r) =>
        r.izinTuru === kinds[key] && !["ret", "iptal"].includes(r.planDurumu),
    );
  if (["payment", "advance"].includes(key))
    return owned(d, "payroll_entries", p).filter(
      (r) =>
        r.period === period &&
        r.kind === (key === "advance" ? "Avans" : "Ücret Ödemesi"),
    );
  if (key === "assignment")
    return owned(d, "shift_assignments", p).filter((r) => r.status !== "İptal");
  if (["vehicle", "machine", "equipment", "ppe"].includes(key))
    return owned(d, "custody_records", p).filter((r) =>
      ["vehicle", "machine"].includes(key)
        ? r.owner_type === "vehicle"
        : r.owner_type === "equipment" &&
          (key === "ppe" ? r.ppe === true : !r.ppe),
    );
  if (key === "training")
    return dossier(d, p).filter((r) => r.category === "İSG eğitimi");
  return null;
}
const money = (n) => {
  if (!Number.isFinite(n)) throw Error("Defter tutarı doğrulanamadı");
  return fmtTL(n) + " TL";
};
export function weeks(d, p, period) {
  const groups = new Map();
  for (const r of owned(d, "puantaj_kayitlari", p)) {
    const day = r.tarih,
      week = addDay(day, -((new Date(day).getUTCDay() + 6) % 7));
    if (!groups.has(week)) groups.set(week, []);
    groups.get(week).push(r);
  }
  return [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .filter(([, rs]) => rs.some((r) => r.tarih.startsWith(period)))
    .map(([start, rs]) => {
      const h = weeklyOvertime(
        rs.map((r) => r.fiiliCalismaSaati * 60),
        { contractWeeklyHours: Number(p.contract_week) || 45, complete: true },
      );
      return [
        start,
        addDay(start, 6),
        h.totalHours,
        h.fazlaSurelerleCalismaSaati,
        h.fazlaMesaiSaati,
      ].map((n) => (typeof n === "number" ? n.toLocaleString("tr-TR") : n));
    });
}
export function makePersonnelSpec(
  d,
  {
    pid,
    key,
    period,
    sourceId,
    extra = {},
    paper = "A4",
    company = {},
    today = todayStr(),
  },
) {
  const p = d.personnel.find((r) => !r.deleted_at && r.id === pid);
  if (
    !p ||
    !Object.hasOwn(types, key) ||
    !["110", "A4"].includes(paper) ||
    (paper === "110" && !thermal.includes(key))
  )
    throw Error("Personel, belge veya kâğıt seçimi geçersiz");
  legalDate(period + "-01");
  const choices = sources(d, p, key, period),
    r = choices?.find((x) => x.id === sourceId);
  if (choices && !r) throw Error("Bu kişiye ait geçerli kaynak kaydı seçin");
  const number = "P-" + uuid().toUpperCase(),
    sections = [];
  const pairs = (title, o) =>
    sections.push({
      title,
      pairs: Object.entries(o).map(([k, v]) => [k, String(v ?? "—")]),
    });
  const note = (text) => sections.push({ text });
  const table = (title, headers, rows) =>
    rows.length
      ? sections.push({
          title,
          headers,
          rows: rows.map((row) => row.map((x) => String(x ?? "—"))),
        })
      : note(title + " için kayıt bulunamadı.");
  note(
    "TASLAK · İMZASIZ · İnsan kontrolü gerekir. " +
      [company.title, company.phone, company.address]
        .filter(Boolean)
        .join(" · "),
  );
  pairs("Çalışan", {
    "Ad soyad": p.name,
    Sicil: p.employee_number,
    Görev: p.role,
    "İşe giriş": p.iseGirisTarihi || p.employment_date || p.start_date,
  });
  if (kinds[key]) {
    pairs(kindName[r.izinTuru], {
      Başlangıç: r.baslangicTarihi,
      Bitiş: r.bitisTarihi,
      İşbaşı: r.isbasiTarihi,
      Karar: decisions[r.planDurumu],
      ...(key === "excuse"
        ? {
            Mazeret: {
              evlilik: "Evlilik",
              olum: "Yakın ölümü",
              evlat_edinme: "Evlat edinme",
              babalik: "Babalık",
              diger: "Diğer",
            }[r.mazeretNedeni],
            "Olay tarihi": r.olayTarihi,
          }
        : {}),
    });
    if (key === "annual")
      pairs("İzin hesabı (gün)", {
        "Hak yılı": r.izinHakYili,
        "Önceki devir": r.balanceSnapshot?.carry,
        "Yeni hak": r.balanceSnapshot?.earned,
        "Önceki kullanım ve plan": r.balanceSnapshot?.priorUsed,
        "Bu izin": r.dusulenIsGunu,
        "Talep sonrası öngörülen": r.balanceSnapshot?.remaining,
        İkame: named(d, "personnel", r.ikameOperatorId),
      });
    note(
      ["donus", "fiili"].includes(r.planDurumu)
        ? "Geçmiş kullanım kaydıdır. Talep ve onay tarihlerini orijinal belgelerle karşılaştırın."
        : "Belirtilen tarihler için izin talep ediyorum. İşveren kararı ve tarihi ____________________. Bu form fiilî kullanım beyanı içermez.",
    );
  }
  if (key === "register") {
    const rows = leaveLedger(d, p, today);
    table(
      "Hak yılları ve planlar",
      ["Hak tarihi", "Devir", "Hak", "Kullanım / plan", "Kalan"],
      rows.map((y) => [
        y.yearKey,
        y.opening,
        y.earned,
        y.used,
        y.availableDays,
      ]),
    );
    table(
      "Çalışılmayan günler · belgelerden tamamlayın",
      ["Hak yılı", "Hastalık", "Askerlik", "Zorunluluk", "Devamsızlık", "Hizmete ara", "Diğer"],
      rows.map(y => [y.yearKey, "____", "____", "____", "____", "____", "____"]),
    );
    const annualRows = owned(d, "izin_kayitlari", p)
      .filter(x => effectiveLeave(x) && x.izinTuru === "yillik")
      .sort((a, b) => a.baslangicTarihi.localeCompare(b.baslangicTarihi));
    table(
      "Yıllık izin dökümü",
      ["Hak yılı", "Başlangıç", "Bitiş", "İşbaşı", "Gün", "Durum"],
      annualRows.map((x) => [
          x.izinHakYili,
          x.baslangicTarihi,
          x.bitisTarihi,
          x.isbasiTarihi,
          x.dusulenIsGunu,
          decisions[x.planDurumu],
        ]),
    );
    table(
      "Fiilî kullanım teyidi · ilk hakta önceki tarih boş kalır",
      ["Hak tarihi", "Önceki hak", "Kıdem", "İzin başlangıcı", "Yol izni", "Fiilî dönüş", "İşçi imzası"],
      annualRows.filter(x => ["fiili","donus"].includes(x.planDurumu)).map(x => [
        x.izinHakYili, "________", "____", x.baslangicTarihi, "____", "________", "________",
      ]),
    );
    note(
      "Boş alanlar sıfır sayılmaz. Kesintileri ve dönüşü belgeyle teyit edin. Plan için kullanım imzası alınmaz.",
    );
    note(
      "Onaylı planlar ayrılmış günlerdir. Geçmiş kullanım için açılış belgeleriyle karşılaştırın. Doğum tarihi " +
        (p.dogumTarihi || p.birth_date || "teyit bekliyor"),
    );
  }
  if (["payment", "advance"].includes(key)) {
    const bank = r.method === "Banka";
    const related = [
      ...(d.cash_records || []).filter(
        (x) => active(x) && x.payroll_entry_id === r.id,
      ),
      ...(d.bank_movements || []).filter(
        (x) =>
          active(x) &&
          x.source_store === "payroll_entries" &&
          x.source_id === r.id,
      ),
    ];
    if (related.length !== 1) throw Error("Tekil hesap hareketi gerekli");
    const leg = (bank ? d.bank_movements : d.cash_records)?.find(
      (x) =>
        active(x) && x.id === (bank ? r.bank_movement_id : r.cash_record_id),
    );
    if (
      !leg ||
      leg.amount !== r.amount ||
      leg.date !== r.date ||
      !(r.amount > 0) ||
      (bank
        ? leg.source_id !== r.id ||
          leg.source_store !== "payroll_entries" ||
          leg.direction !== "OUT" ||
          leg.bank_account_id !== r.bank_account_id
        : r.method !== "Nakit" ||
          leg.payroll_entry_id !== r.id ||
          leg.personnel_id !== pid)
    )
      throw Error("Ödeme kaynağı ile hesap hareketi eşleşmedi");
    pairs("Defter hareketi", {
      İşlem: r.kind,
      Dönem: period,
      Tarih: r.date,
      Yöntem: r.method,
      Tutar: money(r.amount),
    });
    note(
      "Bilgilendirme amaçlıdır. Banka dekontuyla karşılaştırın. Haklardan feragat içermez.",
    );
  }
  if (key === "account") {
    const pay = owned(d, "payroll_entries", p).sort((a, b) =>
      a.date.localeCompare(b.date),
    );
    table(
      "Ücret defteri · tüm dönemler",
      ["Gün", "Dönem", "İşlem", "Yöntem", "Tutar"],
      pay.map((x) => [x.date, x.period, x.kind, x.method, money(x.amount)]),
    );
    note(
      "Defter bakiyesi " +
        money(payrollBalance(pay, p.id)) +
        ". Saha avansları ve masraf iadeleri ayrıca uzlaştırılmalıdır.",
    );
  }
  if (key === "slip") {
    if (
      !extra.verified ||
      extraFields.slip.some((k) => !String(extra[k] ?? "").trim())
    )
      throw Error(
        "Muhasebe pusulasındaki tüm kalemleri ve referansı doğrulayın. Bilinmeyen tutarı sıfır yazmayın.",
      );
    legalDate(extra["Ödeme günü"]);
    for (const k of extraFields.slip.slice(2))
      if (!/^\d+(?:[,.]\d{1,2})?$/.test(extra[k]))
        throw Error(k + " tutarını kontrol edin");
    note(
      "Dönem " +
        period +
        " · Muhasebe verilerinin TL cinsinden aktarımıdır. Hesaplama, tahakkuk veya ödeme yapılmaz.",
    );
  }
  if (key === "attendance") {
    const logs = owned(d, "puantaj_kayitlari", p);
    table(
      period + " · Fiilî süreler",
      ["Gün", "Durum", "Giriş", "Çıkış", "Mola dk", "Saat"],
      dayGrid(d, p, period, { today }).map((g) => {
        const x = logs.find((t) => t.tarih === g.date);
        return [
          g.date,
          { normal: "Normal", hafta_tatili: "Hafta tatili", ubgt: "UBGT" }[
            x?.gunTipi
          ] ||
            g.leaveKind ||
            {
              D: "Devamsız",
              R: "Rapor",
              I: "İzin",
              C: g.auto ? "İş önerisi" : "Çalıştı",
              Y: "Yarım gün",
            }[g.st] ||
            "Teyit yok",
          x?.baslangicSaati,
          x?.bitisSaati,
          x?.araDinlenmeDakika,
          x?.fiiliCalismaSaati?.toLocaleString("tr-TR"),
        ];
      }),
    );
    note(
      "Öneriler süreye dahil değildir. Sürüş, takograf, motor ve fatura saati ayrı incelenir.",
    );
  }
  if (key === "overtime") {
    table(
      "Döneme temas eden tam hafta aralıkları",
      ["Başlangıç", "Bitiş", "Kayıtlı saat", "Fazla süre", "Fazla çalışma"],
      weeks(d, p, period),
    );
    note(
      "Fazla çalışma onay tarihi " +
        (p.fazlaMesaiMuvafakatTarihi || "doğrulanmadı") +
        ". Yazılı onayı ve geri alma bildirimini inceleyin.",
    );
    note(
      "Kayıtlı saatlerden ön inceleme. Eksik hafta, gece vardiyası, denkleştirme, hafta tatili ve tatil ücretleri ayrıca doğrulanır. Aylar arasında aynı haftayı iki kez toplamayın.",
    );
  }
  if (key === "consent")
    note(
      "Yasal sınırlar içinde fazla çalışma ve fazla sürelerle çalışma için kararım  □ Onaylıyorum   □ Onaylamıyorum. Otuz gün önceden yazılı bildirimle onayımı geri alabilirim. Tarih __________",
    );
  if (key === "assignment") {
    pairs("Görev planı", {
      Şantiye: named(d, "sites", r.site_id),
      Görev: r.task,
      Araç: named(d, "vehicles", r.vehicle_id),
      Başlangıç: r.date + " " + r.start,
      Bitiş: (r.end <= r.start ? addDay(r.date) : r.date) + " " + r.end,
    });
    note(
      "Başka işverene devir veya çalışma koşullarında esaslı değişiklik onayı içermez.",
    );
  }
  if (["vehicle", "machine", "equipment", "ppe"].includes(key)) {
    pairs("Teslim ve iade", {
      Varlık: r.asset_name || named(d, "vehicles", r.owner_id),
      Teslim: r.date,
      Durum: r.status,
      İade: r.returned_date,
      Km: r.km,
      "Motor saati": r.machine_hours,
      "Anahtar ve ekipman": r.keys_given,
      "Mevcut hasar / ekler": r.condition,
      "İade notu": r.return_note,
    });
    if (key === "ppe")
      note(
        "Teslim tek başına eğitim veya uygunluk kanıtı değildir. Yenileme ve kullanım kontrolü __________",
      );
  }
  if (key === "training") {
    pairs("Kayıt", {
      Belge: r.doc_no,
      Tarih: r.date,
      "Yeniden inceleme": r.expiry_date,
    });
    note(
      "İç takip taslağı. Katılım tutanağı ve başarı sonrası Ek-2 Temel Eğitim Belgesi ayrı tutulur. Bu çıktı tek başına yeterlilik belgesi değildir. İşe başlama eğitimi fiilî çalışmadan önce, uygulamalı ve yüz yüze en az iki saattir. Temel eğitim süresine eklenmez. Eğitici imzası ______________________. Çalışan ve işveren veya vekili ayrıca imzalar.",
    );
  }
  if (key === "defence")
    note(
      "Aşağıdaki iddiaya ilişkin açıklamanızı ve varsa belgelerinizi iletmeniz istenir. Bir kusur veya yaptırım kararı verilmemiştir.",
    );
  if (key === "incident")
    note(
      "Tespit amaçlıdır. Kusur, borç, kesinti kararı veya resmî iş kazası bildirimi içermez.",
    );
  if (key === "contract")
    note(
      "Hukuki inceleme ve karşılıklı imza gerekir. Çalışma koşulları, mevzuat ve varsa toplu sözleşme ayrıca kontrol edilmelidir.",
    );
  if (key === "service")
    pairs("Çalışma süresi", {
      "İşin türü": p.role,
      "Çıkış tarihi": p.exit_date || "Çıkış doğrulanmadı",
    });
  if (key === "folder")
    table(
      "Dosya envanteri",
      ["Belge", "Düzenleme", "Geçerlilik"],
      dossier(d, p).map((x) => [x.category, x.date, x.expiry_date]),
    );
  if (extraFields[key])
    pairs(
      "İncelenecek bilgiler",
      Object.fromEntries(
        extraFields[key].map((k) => [k, extra[k] || "________________"]),
      ),
    );
  return {
    hrPrint: true,
    paper,
    template: "personnel_activity",
    audience: "internal",
    number,
    title: types[key],
    filename: number + ".pdf",
    sections,
    signatures: ["Personel", "İşveren / Kaşe"],
  };
}
