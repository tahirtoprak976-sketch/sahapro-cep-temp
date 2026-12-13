import { esc, downloadBlob, trDate } from "../ui.js";
import { todayStr, uuid, fmtTL } from "../core.js";
import { buildDocument } from "../document-engine.js";
import { payrollFor } from "../payroll-core.js";
import { saveShift, saveCustody, returnCustody } from "../solo-db.js";
import { active, leaveHistory, leaveLedger, kindName } from "./workflow.js";
import {
  types,
  decisions,
  thermal,
  extraFields,
  qualifications,
  equipment,
  dossier,
  overview,
  readiness,
  weeks,
  sources,
  makePersonnelSpec,
} from "./centre.js";
import {
  requireOwner,
  authorize,
  openArchive,
  archive,
  cancelArchive,
} from "./vault.js";

const label = (x) => esc(String(x ?? "—"));
const row = (a, b) =>
  '<div style="padding:9px 0;border-bottom:1px solid var(--line)"><span class="small muted">' +
  label(a) +
  "</span><br><strong>" +
  label(b) +
  "</strong></div>";
const option = (v, t) =>
  '<option value="' + label(v) + '">' + label(t) + "</option>";
const options = (a) => a.map((t) => option(t, t)).join("");
const field = (t, body) =>
  '<label class="field">' + label(t) + body + "</label>";
const input = (t, name, type = "text", v = "", attrs = "") =>
  field(
    t,
    '<input name="' +
      label(name) +
      '" type="' +
      type +
      '" value="' +
      label(v) +
      '" ' +
      attrs +
      ">",
  );
const select = (t, k, opts) =>
  field(t, '<select name="' + k + '">' + opts + "</select>");
const btn = (t, k, primary = false) =>
  '<button type="button" class="btn ' +
  (primary ? "primary" : "") +
  '" data-hr="' +
  k +
  '">' +
  label(t) +
  "</button>";
const link = (t, url) =>
  '<a class="btn" href="' + esc(url) + '">' + label(t) + "</a>";
const month = () => todayStr().slice(0, 7);
const sourceName = (r) =>
  [
    r.date || r.baslangicTarihi,
    r.doc_no ||
      r.task ||
      r.asset_name ||
      r.kind ||
      decisions[r.planDurumu] ||
      r.status,
    r.amount != null ? fmtTL(r.amount) + " TL" : "",
    r.start,
    r.end,
  ]
    .filter(Boolean)
    .join(" · ");
const listOpts = (rs) =>
  option("", "Seçin") + rs.map((r) => option(r.id, r.name || r.plate)).join("");
const owned = (d, k, p) =>
  d[k].filter((x) => active(x) && x.personnel_id === p.id);
const badge = (d, p) =>
  readiness(d, p)
    .map((x) =>
      row(x.category, x.state + (x.expiry ? " · " + trDate(x.expiry) : "")),
    )
    .join("");
export function mountSummary(el, d) {
  requireOwner();
  const { warnings, stats, due, advances } = overview(d);
  const people = d.personnel.filter(active);
  const upcoming = d.izin_kayitlari
    .filter(
      (x) =>
        active(x) &&
        ["onayli", "fiili"].includes(x.planDurumu) &&
        x.baslangicTarihi > todayStr(),
    )
    .sort((a, b) => a.baslangicTarihi.localeCompare(b.baslangicTarihi));
  const tasks = d.shift_assignments.filter(
    (x) => active(x) && x.date === todayStr() && x.status !== "İptal",
  );
  const go = (p, t) =>
    p ? link(p.name + " · " + t, "#/personel/" + encodeURIComponent(p.id)) : "";
  el.className = "card";
  el.innerHTML =
    '<h2>Personel merkezi</h2><div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">' +
    stats
      .map(
        ([k, n]) =>
          '<div style="background:var(--bg);border-radius:12px;padding:10px;overflow-wrap:anywhere"><strong style="font-size:21px">' +
          n +
          '</strong><div class="small">' +
          k +
          "</div></div>",
      )
      .join("") +
    "</div><details><summary>Görevler, izinler ve ödemeler · " +
    advances.length +
    " avans kontrolü</summary>" +
    upcoming
      .map((x) =>
        go(
          people.find((p) => p.id === x.personelId),
          trDate(x.baslangicTarihi) + " · " + kindName[x.izinTuru],
        ),
      )
      .join("") +
    tasks
      .map((x) =>
        go(
          people.find((p) => p.id === x.personnel_id),
          x.task,
        ),
      )
      .join("") +
    advances.map((p) => go(p, "Avans / eksi bakiye kontrolü")).join("") +
    due.map((p) => go(p, "Ücret defteri")).join("") +
    '<p class="small">Defterde pozitif bakiyesi olan kişiler gösterilir. Avansları ödeme öncesi uzlaştırın.</p></details><details><summary>Belge kontrolü (' +
    warnings.length +
    ")</summary>" +
    people
      .map((p) => {
        const w = warnings.filter((x) => x.p === p);
        return w.length
          ? go(p, w.length + " uyarı") +
              '<p class="small">' +
              w.map((x) => label(x.category + " · " + x.state)).join("<br>") +
              "</p>"
          : "";
      })
      .join("") +
    "</details>";
}
const tabs = [
  "Genel bilgiler",
  "İzinler",
  "Puantaj",
  "Maaş ve avans",
  "Araç ve makine",
  "İSG ve yeterlilik",
  "Özlük dosyası",
  "Belgeler ve yazdırma",
];
export function mountCentre(root, d, p, db) {
  requireOwner();
  const id = encodeURIComponent(p.id),
    pid = p.id;
  root.style = "overflow-wrap:anywhere";
  root.innerHTML =
    '<h2>Personel merkezi</h2><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px">' +
    tabs
      .map(
        (x, i) =>
          '<button class="btn sm" style="min-width:0;white-space:normal" data-hr-tab="' +
          i +
          '">' +
          x +
          "</button>",
      )
      .join("") +
    '</div><section data-hr-body style="padding:14px 0"></section><div role="status" data-hr-msg></div>';
  const box = root.querySelector("[data-hr-body]"),
    msg = root.querySelector("[data-hr-msg]"),
    q = (s) => box.querySelector(s),
    get = (k) => q('[name="' + k + '"]')?.value?.trim() || "";
  let tab = 0,
    busy = false,
    request;
  const notify = (text) => {
    msg.textContent = text;
    msg.className = text ? "notice" : "";
  };
  const run = async (fn) => {
    if (busy) return;
    busy = true;
    notify("");
    try {
      requireOwner();
      await fn();
    } catch (e) {
      notify(e.message);
    } finally {
      busy = false;
    }
  };
  const bind = (k, fn) =>
    q('[data-hr="' + k + '"]')?.addEventListener("click", () => run(fn));
  const refresh = async (text) => {
    d = await db.dumpAll();
    p = d.personnel.find((x) => x.id === pid && !x.deleted_at);
    if (!p) throw Error("Kart değişti. Yeniden açın.");
    render(tab);
    notify(text);
  };
  function render(i) {
    requireOwner();
    tab = i;
    request = uuid();
    notify("");
    root.querySelectorAll("[data-hr-tab]").forEach((x, j) => {
      x.classList.toggle("primary", i === j);
      x.setAttribute("aria-pressed", String(i === j));
    });
    box.innerHTML = "";
    const nav = (text, href) => (active(p) ? link(text, href) : "");
    if (i === 0)
      box.innerHTML =
        row(
          p.name,
          [p.employee_number, p.role, active(p) ? "Aktif" : "Pasif"]
            .filter(Boolean)
            .join(" · "),
        ) +
        row(
          "İşe giriş / çıkış",
          [p.iseGirisTarihi || p.employment_date, p.exit_date]
            .filter(Boolean)
            .join(" – ") || "Teyit bekliyor",
        ) +
        row("Telefon", p.phone) +
        link("Kartı düzenle", "#/personel/" + id + "/edit");
    if (i === 1) {
      let text = "";
      try {
        text =
          leaveLedger(d, p, todayStr())
            .map((x) =>
              row(
                trDate(x.yearKey) + " · " + x.availableDays + " gün uygun",
                "Devir " +
                  x.opening +
                  " · Hak " +
                  x.earned +
                  " · Kullanım ve plan " +
                  x.used,
              ),
            )
            .join("") || "Henüz hak yılı yok";
      } catch (e) {
        text = label(e.message);
      }
      box.innerHTML =
        nav(
          "İzin talebi ve kararlar",
          "#/izin-puantaj?pid=" + id + "&tab=izin",
        ) +
        "<p>" +
        text +
        "</p>" +
        d.izin_kayitlari
          .filter((x) => leaveHistory(x) && x.personelId === pid)
          .map((x) =>
            row(
              kindName[x.izinTuru] + " · " + decisions[x.planDurumu],
              trDate(x.baslangicTarihi) + " – " + trDate(x.bitisTarihi),
            ),
          )
          .join("");
    }
    if (i === 2)
      box.innerHTML =
        row(
          "Fazla çalışma onayı",
          p.fazlaMesaiMuvafakatTarihi
            ? "Belge tarihi " +
                trDate(p.fazlaMesaiMuvafakatTarihi) +
                " · Geri alma bildirimini kontrol edin"
            : "Teyit yok · Yazılı onayı inceleyin",
        ) +
        nav("Fiilî çalışma gir", "#/izin-puantaj?pid=" + id + "&tab=puantaj") +
        weeks(d, p, month())
          .map(([a, b, h, s, f]) =>
            row(
              trDate(a) + " – " + trDate(b),
              h + " sa · Fazla süre " + s + " · Fazla çalışma " + f,
            ),
          )
          .join("") +
        '<p class="small">Kayıtlı sürelerle ön kontrol. İş ve motor saatleri dahil edilmez. Sürücü için takograf, sürüş ve dinlenme kayıtlarını ayrıca inceleyin.</p>';
    if (i === 3) {
      const r = payrollFor(d, p, month());
      box.innerHTML =
        nav("Ücret ve avans defteri", "#/ucretler?personnel_id=" + id) +
        nav("Aylık hesap", "#/puantaj/" + id) +
        row(
          month() + " · " + r.type,
          "Avans " + fmtTL(r.advances) + " TL · Ödeme " + fmtTL(r.paid) + " TL",
        ) +
        '<p class="small">Geçmiş ayı aylık hesaptan seçin. Banka dekontunu özlük dosyasından bağlayın. Muhasebe bordrosunu kontrol etmeden ödeme yapmayın.</p>';
    }
    if (i === 4) assets();
    if (i === 5) {
      box.innerHTML =
        badge(d, p) +
        '<p class="small">Belge tarihi tek başına görev uygunluğunu kanıtlamaz. Sağlık tanısı kaydetmeyin.</p>' +
        btn("Belge ekle", "folder") +
        btn("KKD teslimi", "asset");
      bind("folder", () => render(6));
      bind("asset", () => render(4));
    }
    if (i === 6) folder();
    if (i === 7) print();
  }
  function assets() {
    const old = owned(d, "custody_records", p);
    const asset = (x) =>
      x.asset_name ||
      d.vehicles.find((v) => v.id === x.owner_id)?.name ||
      "Araç";
    box.innerHTML =
      old
        .map(
          (x, i) =>
            row(asset(x), x.date + " · " + x.status) +
            (x.status === "Teslim Edildi" ? btn("İade al", "back" + i) : ""),
        )
        .join("") +
      owned(d, "shift_assignments", p)
        .map((x) =>
          row(
            x.task,
            x.date + " " + x.start + " – " + x.end + " · " + x.status,
          ),
        )
        .join("");
    old.forEach((x, i) =>
      bind("back" + i, async () => {
        const date = prompt("İade tarihi (YYYY-AA-GG)", todayStr());
        if (!date) return;
        const note = prompt(asset(x) + " iade notu");
        if (!note) return;
        await returnCustody(x.id, date, note);
        await refresh("İade kaydedildi");
      }),
    );
    if (!active(p)) return;
    const form = document.createElement("div");
    box.append(form);
    form.innerHTML =
      select(
        "Yeni işlem",
        "mode",
        options([
          "Şantiye görevi",
          "Araç veya makine teslimi",
          "Ekipman teslimi",
          "KKD teslimi",
        ]),
      ) +
      input("Başlangıç / teslim", "date", "date", todayStr()) +
      '<div data-fields></div><div class="notice" data-ready></div>' +
      btn("Kontrol et ve kaydet", "asset-save", true);
    const warn = () => {
      const issues = readiness(d, p, get("date") || todayStr()).filter(
        (x) => x.state !== "Tarih geçerli",
      );
      q("[data-ready]").textContent =
        "Görev uygunluğunu doğrulayın. " +
        issues.map((x) => x.category + " · " + x.state).join(", ");
    };
    const fields = () => {
      const m = q("[name=mode]").selectedIndex;
      q("[data-fields]").innerHTML =
        (m < 2
          ? select(
              "Araç / makine",
              "vehicle",
              listOpts(d.vehicles.filter(active)),
            )
          : "") +
        (m === 0
          ? select("Şantiye", "site", listOpts(d.sites.filter(active))) +
            input("Görev", "task") +
            input("Başlama", "start", "time") +
            input("Bitiş (erken saat ertesi gün)", "end", "time") +
            input("Mola (dk)", "breaks", "number")
          : m === 1
            ? input("Kilometre", "km", "number") +
              input("Motor saati", "hours", "number") +
              input("Anahtar ve ekipman", "keys")
            : (m === 3 ? select("KKD", "ppe", options(equipment)) : "") +
              input("Ekipman ve tekil seri numarası", "asset")) +
        (m
          ? input("Durum / mevcut hasar", "condition") +
            '<p class="small">Hasar fotoğrafını özlük dosyasında bu teslimle bağlayın.</p>'
          : "");
      warn();
    };
    q("[name=mode]").onchange = fields;
    q("[name=date]").onchange = warn;
    fields();
    bind("asset-save", async () => {
      const m = q("[name=mode]").selectedIndex,
        date = get("date"),
        vehicle = get("vehicle");
      if (
        !confirm(
          p.name +
            " · " +
            get("mode") +
            " · " +
            date +
            "\n" +
            q("[data-ready]").textContent +
            "\nOnaylıyor musunuz?",
        )
      )
        return;
      if (!m) {
        const site = d.sites.find((x) => active(x) && x.id === get("site"));
        if (!site) throw Error("Şantiye seçin");
        await saveShift(
          {
            personnel_id: pid,
            site_id: site.id,
            customer_id: site.customer_id,
            vehicle_id: vehicle || null,
            date,
            task: get("task"),
            start: get("start"),
            end: get("end"),
            break_minutes: Number(get("breaks")),
          },
          request,
        );
      } else {
        if (m > 1 && !get("asset"))
          throw Error("Ekipman seri numarası gerekli");
        const counter = (k) => {
          if (!get(k)) return null;
          const n = Number(get(k));
          if (!Number.isFinite(n) || n < 0)
            throw Error("Sayaç değeri geçersiz");
          return n;
        };
        await saveCustody(
          {
            personnel_id: pid,
            owner_type: m === 1 ? "vehicle" : "equipment",
            owner_id: vehicle || null,
            date,
            asset_name: [get("ppe"), get("asset")].filter(Boolean).join(" "),
            ppe: m === 3,
            condition: get("condition"),
            km: counter("km"),
            machine_hours: counter("hours"),
            keys_given: get("keys"),
          },
          request,
        );
      }
      await refresh("Kayıt tamamlandı");
    });
  }
  function folder() {
    const docs = dossier(d, p),
      links = [];
    for (const store of ["custody_records", "payroll_entries"])
      for (const r of owned(d, store, p))
        links.push({ store, id: r.id, text: sourceName(r) });
    box.innerHTML =
      '<p class="small">Yalnız gereken belgeyi ekleyin. Sağlık için sadece uygunluk süresini içeren belge kullanın. Dosya şifrelenir. Belge türü ve tarihler yedekte görünür. Arşiv parolasını ayrı koruyun.</p>' +
      link("Güvenlik", "#/guvenlik") +
      select(
        "Belge türü",
        "category",
        options([
          ...qualifications,
          "Banka dekontu",
          "Fazla çalışma onayı",
          "Onay geri alma bildirimi",
          "Hasar fotoğrafı",
          "Muhasebe bordrosu",
          "Takograf",
          "Diğer",
        ]),
      ) +
      input("Belge referansı (kimlik numarası kullanmayın)", "doc") +
      input("Belge tarihi", "date", "date", todayStr()) +
      input("Geçerlilik sonu", "expiry", "date") +
      input("Saklama ihtiyacını gözden geçir", "review", "date") +
      select(
        "İlgili hareket",
        "linked",
        option("", "Bağlantısız") +
          links.map((x, i) => option(i, x.text)).join(""),
      ) +
      input(
        "PDF veya fotoğraf",
        "file",
        "file",
        "",
        'accept="application/pdf,image/jpeg,image/png,image/webp"',
      ) +
      input(
        "Arşiv parolası (en az 12 karakter)",
        "secret",
        "password",
        "",
        'autocomplete="new-password"',
      ) +
      btn("Şifrele ve arşivle", "store", true) +
      docs
        .map(
          (x, i) =>
            row(
              x.category,
              x.date + " · " + (x.expiry_date || "Bitiş belirtilmedi"),
            ) +
            (x.personnel_vault
              ? (x.review_on <= todayStr()
                  ? "<p>Saklama süresini inceleyin.</p>"
                  : "") +
                btn("Parola ile indir", "open" + i) +
                btn("İptal et", "cancel" + i)
              : ""),
        )
        .join("");
    bind("store", async () => {
      const source = links[get("linked")],
        category = get("category");
      if (
        category === "Banka dekontu" &&
        (source?.store !== "payroll_entries" ||
          !d.payroll_entries.some(
            (x) =>
              x.id === source.id && x.method === "Banka" && x.bank_movement_id,
          ))
      )
        throw Error("Bankadan ödeme veya avans seçin");
      if (category === "Hasar fotoğrafı" && source?.store !== "custody_records")
        throw Error("Bir zimmet kaydı seçin");
      await archive({
        pid,
        category,
        docNo: get("doc"),
        date: get("date"),
        expiry: get("expiry"),
        review: get("review"),
        file: q("[name=file]").files[0],
        secret: get("secret"),
        linked: source ? { store: source.store, id: source.id } : null,
      });
      await refresh("Belge şifreli olarak kaydedildi");
    });
    docs.forEach((x, i) => {
      bind("open" + i, async () => {
        const secret = get("secret");
        if (!secret) throw Error("Arşiv parolasını girin");
        q("[name=secret]").value = "";
        const file = await openArchive(db, x.id, pid, secret);
        if (box.isConnected)
          downloadBlob(file, "personel." + file.type.split("/")[1]);
      });
      bind("cancel" + i, async () => {
        const reason = prompt("Belge geçmişte korunur. İptal gerekçesi");
        if (reason) {
          await cancelArchive(pid, x.id, reason);
          await refresh("İptal kaydedildi");
        }
      });
    });
  }
  function print() {
    box.innerHTML =
      select(
        "Belge",
        "kind",
        Object.entries(types)
          .map(([v, t]) => option(v, t))
          .join(""),
      ) +
      input("Hesap dönemi", "month", "month", month()) +
      '<div data-extra></div><p class="small">Yalnız iç kullanım. Yönetici doğrulaması gerekir. İmzalı asılları normal kâğıtta saklayın.</p>' +
      link("Güvenlik", "#/guvenlik") +
      btn("PDF hazırla", "prepare", true) +
      "<div data-output></div>";
    const output = q("[data-output]");
    const update = () => {
      const key = get("kind"),
        rows = sources(d, p, key, get("month"));
      output.replaceChildren();
      q("[data-extra]").innerHTML =
        (rows
          ? select(
              "Kaynak kayıt",
              "source",
              option("", rows.length ? "Seçin" : "Uygun kayıt yok") +
                rows
                  .map((x) =>
                    option(
                      x.id,
                      sourceName(x) +
                        (x.owner_id
                          ? " " +
                            (d.vehicles.find((v) => v.id === x.owner_id)
                              ?.name || "")
                          : ""),
                    ),
                  )
                  .join(""),
            )
          : "") +
        select(
          "Kâğıt",
          "paper",
          option("A4", "A4 · 210 mm") +
            (thermal.includes(key) ? option("110", "110 mm rulo") : ""),
        ).concat(
          (extraFields[key] || [])
            .map((k, i) =>
              input(k, "extra" + i, k === "Ödeme günü" ? "date" : "text"),
            )
            .join(""),
        ) +
        (key === "slip"
          ? '<label><input type="checkbox" name="verify"> Muhasebe bordrosuyla karşılaştırdım.</label>'
          : "");
    };
    q("[name=kind]").onchange = update;
    q("[name=month]").onchange = update;
    update();
    let revision = 0;
    box.oninput = (e) => {
      if (!output.contains(e.target)) {
        revision++;
        output.replaceChildren();
      }
    };
    bind("prepare", async () => {
      output.replaceChildren();
      const originalRevision = revision;
      const key = get("kind"),
        params = {
          pid,
          key,
          period: get("month"),
          sourceId: get("source"),
          paper: get("paper"),
          company: (await db.metaGet("company_profile")) || {},
          extra: {
            verified: !!q("[name=verify]")?.checked,
            ...Object.fromEntries(
              (extraFields[key] || []).map((k, i) => [k, get("extra" + i)]),
            ),
          },
        };
      const initial = makePersonnelSpec(d, params);
      await authorize();
      const spec = makePersonnelSpec(await db.dumpAll(), params);
      if (JSON.stringify(initial.sections) !== JSON.stringify(spec.sections))
        throw Error("Kaynak değişti. Dosyayı yenileyin.");
      const blob = await buildDocument(spec);
      requireOwner();
      if (
        !output.isConnected ||
        get("kind") !== key ||
        originalRevision !== revision
      )
        throw Error("Form değişti. Belgeyi tekrar hazırlayın.");
      const file = new File([blob], spec.filename, { type: blob.type });
      output.innerHTML =
        row(spec.title, spec.number) +
        '<p class="small">İmzasız PDF. Yazdırırken doğru ruloyu takın ve sistem penceresinde 1 veya 2 kopya seçin. Aynı numarayı yeniden basabilirsiniz.</p>' +
        btn("PDF indir", "pdf", true) +
        btn("Aç ve yazdır", "open") +
        btn("Paylaş", "share") +
        "<details><summary>Şifreli arşive ekle</summary>" +
        input("Saklama kontrol tarihi", "review", "date") +
        input(
          "Arşiv parolası",
          "secret",
          "password",
          "",
          'autocomplete="new-password"',
        ) +
        btn("Arşivle", "archive") +
        "</details>";
      bind("pdf", () => downloadBlob(blob, spec.filename));
      bind("open", () => {
        const url = URL.createObjectURL(blob);
        window.open(url, "_blank", "noopener");
        setTimeout(() => URL.revokeObjectURL(url), 120000);
        notify("PDF açılmazsa indirin ve Android yazdır menüsünü kullanın.");
      });
      bind("share", async () => {
        if (!navigator.canShare?.({ files: [file] }))
          throw Error(
            "Dosya paylaşımı desteklenmiyor. PDF indir seçeneğini kullanın.",
          );
        if (
          confirm(p.name + " için özel belge paylaşılacak. Alıcıyı doğrulayın.")
        )
          await navigator.share({ files: [file], title: spec.title });
      });
      bind("archive", async () => {
        await archive({
          pid,
          category: "İmzasız " + spec.title,
          docNo: spec.number,
          date: todayStr(),
          review: get("review"),
          secret: get("secret"),
          file,
        });
        q("[name=secret]").value = "";
        notify("İmzasız kopya arşivlendi");
      });
    });
  }
  root.querySelectorAll("[data-hr-tab]").forEach(
    (b, i) =>
      (b.onclick = () =>
        run(async () => {
          d = await db.dumpAll();
          p = d.personnel.find((x) => x.id === pid && !x.deleted_at);
          if (!p) throw Error("Personel bulunamadı");
          render(i);
        })),
  );
  render(0);
}
