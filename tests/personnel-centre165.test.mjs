import assert from "node:assert/strict";
import {
  readiness,
  types,
  thermal,
  overview,
  dossier,
  makePersonnelSpec,
  sources,
} from "../js/personnel-legal/centre.js";
import {
  leaveDecision,
  leaveHistory,
  leaveLedger,
  effectiveLeave,
} from "../js/personnel-legal/workflow.js";
import {
  chargeableLeaveDays,
  annualEntitlement,
} from "../js/personnel-legal/core.js";
import { legalCalendar } from "../js/personnel-legal/calendar.js";
import { shiftFields } from "../js/solo-core.js";
import { validatePersonnelRestore } from "../js/personnel-legal/restore.js";
const pid = "TEST-P",
  p = {
    id: pid,
    name: "TEST Şule",
    iseGirisTarihi: "2025-02-01",
    dogumTarihi: "1975-01-01",
    role: "Şoför",
    identity_number: "TEST-HIDDEN",
  };
const today = "2026-12-12",
  period = "2026-12";
assert.equal(annualEntitlement(p, "2026-01-31").days, 0);
assert.equal(annualEntitlement(p, "2026-02-01").days, 20);
assert.throws(() => leaveLedger({}, p, today), /açılış/);
for (const weeklyRestDays of [[0], [0, 6]])
  assert.equal(
    chargeableLeaveDays("2026-04-20", "2026-04-26", {
      calendar: legalCalendar,
      weeklyRestDays,
    }).days,
    weeklyRestDays.length === 1 ? 5 : 4,
  );
const plan = {
  id: "TEST-L",
  rev: 1,
  personelId: pid,
  baslangicTarihi: "2026-12-11",
  bitisTarihi: today,
  isbasiTarihi: "2026-12-14",
  planDurumu: "onayli",
  belgeDurumu: "imza_bekliyor",
};
const cancel = leaveDecision(plan, "iptal", "TEST", today, today);
assert.equal(effectiveLeave(cancel), false);
// Exact read filter deployed in v3.10.61. New decisions must still be visible as history.
const oldCharged = r => !r.deleted_at && r.active !== false && r.planDurumu !== "taslak";
const denied = leaveDecision({...plan, planDurumu:"taslak"}, "ret", "TEST", today, today);
for (const row of [cancel, denied]) {
  assert.equal(oldCharged(row), false);
  assert.equal(leaveHistory(row), true);
  assert.equal(leaveHistory({...row, deleted_at:today}), false);
  assert.equal(effectiveLeave(row), false);
  await assert.rejects(validatePersonnelRestore({personnel:[p], izin_kayitlari:[{...row, active:true}]}, []), /Ret veya iptal/);
}
const used = leaveDecision(plan, "donus", "TEST", plan.isbasiTarihi, today);
assert.ok(oldCharged(used) && effectiveLeave(used));
assert.throws(
  () => leaveDecision(plan, "donus", "TEST", today, today),
  /henüz/,
);
assert.throws(() => leaveDecision(cancel, "donus", "TEST", today, today));
assert.throws(() =>
  leaveDecision(
    { ...plan, belgeDurumu: "imzali_arsiv" },
    "iptal",
    "TEST",
    today,
    today,
  ),
);
const d = {
  personnel: [p],
  izin_kayitlari: [plan],
  documents: [
    {
      id: "TEST-D",
      category: "Ehliyet",
      owner_type: "personnel",
      owner_id: pid,
      date: "2026-01-01",
      expiry_date: "2026-12-25",
    },
    {
      id: "TEST-other",
      owner_type: "personnel",
      owner_id: "other",
      category: "SRC",
      expiry_date: "2027-06-01",
    },
  ],
};
assert.equal(overview(d, today).stats[2][1], 1);
assert.equal(
  readiness(d, p, today).find((x) => x.category === "Ehliyet").state,
  "Yaklaşıyor",
);
assert.equal(
  readiness(d, p, today).find((x) => x.category === "SRC").state,
  "Eksik",
);
assert.throws(
  () =>
    shiftFields(d, {
      personnel_id: pid,
      date: "2026-12-10",
      task: "TEST",
      start: "23:00",
      end: "02:00",
    }),
  /izinli/,
);
assert.equal(
  dossier(
    {
      ...d,
      documents: [
        ...d.documents,
        {
          id: "TEST-V",
          owner_type: "personnel",
          owner_id: pid,
          voids: "TEST-D",
        },
      ],
    },
    p,
  ).length,
  0,
);
await assert.rejects(
  validatePersonnelRestore(
    {
      ...d,
      documents: [
        { ...d.documents[0], personnel_id: pid, personnel_vault: true },
      ],
    },
    [],
  ),
  /Şifreli/,
);
const entry = {
  personnel_id: pid,
  id: "TEST-A",
  amount: 300,
  kind: "Avans",
  date: today,
  period,
  method: "Nakit",
  cash_record_id: "TEST-C",
};
const cash = {
  id: "TEST-C",
  personnel_id: pid,
  date: today,
  payroll_entry_id: entry.id,
  amount: 300,
};
const data = {
  ...d,
  payroll_entries: [entry, { ...entry, id: "TEST-B", personnel_id: "other" }],
  cash_records: [cash],
};
assert.equal(Object.keys(types).length, 22);
assert.deepEqual(thermal, ["excuse", "advance", "payment"]);
const spec = (key, sourceId, changes = {}, paper = "A4") =>
  makePersonnelSpec(
    { ...data, ...changes },
    { key, sourceId, pid, period, paper, today },
  );
assert.equal(sources(data, p, "advance", period).length, 1);
assert.throws(() => spec("advance", "TEST-B"), /kaynak/);
assert.throws(() => spec("slip"), /Muhasebe/);
assert.throws(() => spec("contract", null, {}, "110"));
assert.throws(
  () => spec("advance", entry.id, { cash_records: [{ ...cash, amount: 303 }] }),
  /eşleşmedi/,
);
assert.throws(
  () =>
    spec("advance", entry.id, {
      cash_records: [cash, { ...cash, id: "TEST-C2" }],
    }),
  /Tekil/,
);
assert.throws(
  () =>
    spec("advance", entry.id, {
      cash_records: [{ ...cash, personnel_id: "other" }],
    }),
  /eşleşmedi/,
);
const old = structuredClone(data);
for (const key of ["folder", "advance", "contract", "incident", "account"]) {
  const pdf = spec(key, entry.id);
  assert.equal(pdf.audience, "internal");
  assert.match(JSON.stringify(pdf), /İMZASIZ/);
  assert.ok(!JSON.stringify(pdf).includes("TEST-HIDDEN"));
  assert.notEqual(pdf.number, spec(key, entry.id).number);
}
assert.deepEqual(data, old);
console.log(
  "personnel165 PASS · tenure, calendar, decisions, assignments, scopes, private archive and payment integrity",
);
