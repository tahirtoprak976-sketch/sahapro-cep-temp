import { encodeBackup, decodeBackup, backupKind } from "../backup-crypt.js";
import { isSessionUnlocked, reauth, lockEnabled } from "../security.js";
import { newRecord, uuid, todayStr, nowISO, stableStringify } from "../core.js";
import { transaction } from "../enterprise-db.js";
import { prepareAttachment } from "../attachment-safety.js";
import { legalDate } from "./core.js";
import { dossier } from "./centre.js";
import { active } from "./workflow.js";

export function requireOwner() {
  if (localStorage.getItem("sp_role") !== "boss" || !isSessionUnlocked())
    throw Error("Açık yönetici oturumu gerekli");
}
export async function authorize() {
  requireOwner();
  if (!(await lockEnabled()))
    throw Error(
      "Özel belge işlemleri için Güvenlik ekranından yönetici kilidini etkinleştirin.",
    );
  if (!(await reauth("Personel belgesi"))) throw Error("İşlem iptal edildi");
  requireOwner();
}
function bytes64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 16384)
    s += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(s);
}
const sha = async (blob) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()),
    ),
    (x) => x.toString(16).padStart(2, "0"),
  ).join("");
export async function archive({
  pid,
  category,
  docNo,
  date,
  expiry,
  review,
  file,
  secret,
  linked = null,
}) {
  await authorize();
  if (!secret || secret.trim().length < 12)
    throw Error("Arşiv parolası en az 12 karakter olmalı");
  if (
    !category ||
    !docNo?.trim() ||
    legalDate(date) > todayStr() ||
    legalDate(review) < todayStr() ||
    (expiry && legalDate(expiry) < date)
  )
    throw Error("Belge numarasını ve tarihleri kontrol edin");
  if (!file?.size || file.size > 10 * 1024 * 1024)
    throw Error("En çok 10 MB PDF veya fotoğraf seçin");
  const checked = await prepareAttachment(file);
  if (
    !["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(
      checked.type,
    )
  )
    throw Error("PDF veya fotoğraf gerekli");
  const id = uuid(),
    aid = uuid(),
    payload = await encodeBackup(
      {
        pid,
        id,
        docNo,
        category,
        date,
        expiry: expiry || null,
        linked,
        type: checked.type,
        data: bytes64(new Uint8Array(await checked.arrayBuffer())),
      },
      secret,
    );
  const blob = new Blob([payload], { type: "application/octet-stream" }),
    hash = await sha(blob);
  requireOwner();
  return transaction(
    [
      "personnel",
      "documents",
      "attachments",
      "payroll_entries",
      "custody_records",
      "bank_movements",
    ],
    (d, t) => {
      requireOwner();
      if (!d.personnel.some((p) => p.id === pid && !p.deleted_at))
        throw Error("Personel bulunamadı");
      if (category === "Banka dekontu") {
        const pay =
          linked?.store === "payroll_entries" &&
          d.payroll_entries.find(
            (r) => active(r) && r.personnel_id === pid && r.id === linked.id,
          );
        if (
          !pay?.bank_movement_id ||
          pay.method !== "Banka" ||
          !d.bank_movements.some(
            (m) =>
              active(m) &&
              m.id === pay.bank_movement_id &&
              m.source_id === pay.id &&
              m.source_store === "payroll_entries" &&
              m.direction === "OUT" &&
              m.bank_account_id === pay.bank_account_id &&
              m.amount === pay.amount &&
              m.date === pay.date,
          )
        )
          throw Error("Banka hareketi doğrulanamadı");
      }
      if (
        linked &&
        (!["payroll_entries", "custody_records"].includes(linked.store) ||
          !d[linked.store].some(
            (r) => active(r) && r.id === linked.id && r.personnel_id === pid,
          ))
      )
        throw Error("Bağlantı başka personele ait veya geçersiz");
      if (
        dossier(d, { id: pid }).some(
          (x) =>
            x.personnel_vault &&
            (x.doc_no === docNo ||
              (linked?.store === "payroll_entries" &&
                x.linked?.id === linked.id)),
        )
      )
        throw Error("Bu belge veya dekont zaten arşivde");
      const row = newRecord({
        id,
        owner_type: "personnel",
        personnel_id: pid,
        owner_id: pid,
        category,
        date,
        expiry_date: expiry || null,
        review_on: review,
        doc_no: docNo,
        personnel_vault: true,
        vault_attachment: aid,
        vault_sha256: hash,
        linked,
      });
      t.add("documents", row);
      t.add("attachments", {
        id: aid,
        record_type: "document",
        record_id: id,
        kind: "personnel_encrypted",
        type: blob.type,
        name: "ozluk.spbk",
        size: blob.size,
        blob,
        created_at: nowISO(),
      });
      return row;
    },
    { action: "personnel_archive", id, aid },
  );
}
export async function openArchive(db, id, pid, secret) {
  await authorize();
  const d = await db.dumpAll(),
    row = dossier(d, { id: pid }).find((x) => x.id === id && x.personnel_vault);
  if (!row) throw Error("Etkin arşiv kaydı bulunamadı");
  const a = await db.get("attachments", row.vault_attachment);
  if (a?.record_id !== id || (await sha(a.blob)) !== row.vault_sha256)
    throw Error("Arşiv dosyası doğrulanamadı");
  const decoded = await verifyVaultPayload(row,a,secret);
  requireOwner();
  if ((await db.getAll("documents")).some((x) => x.voids === id))
    throw Error("Belge iptal edildi");
  return prepareAttachment(
    new File(
      [Uint8Array.from(atob(decoded.data), (c) => c.charCodeAt(0))],
      "belge." + decoded.type.split("/")[1],
      { type: decoded.type },
    ),
  );
}
export async function cancelArchive(pid, id, reason) {
  await authorize();
  if (!reason?.trim()) throw Error("İptal nedeni gerekli");
  return transaction(
    ["documents"],
    (d, t) => {
      requireOwner();
      const row = dossier(d, { id: pid }).find(
        (x) => x.id === id && x.personnel_vault,
      );
      if (!row) throw Error("Belge bulunamadı veya zaten iptal edilmiş");
      t.add(
        "documents",
        newRecord({
          id: "void-" + id,
          owner_type: "personnel",
          owner_id: pid,
          personnel_id: pid,
          category: "Belge iptali",
          date: todayStr(),
          doc_no: "IP-" + uuid(),
          personnel_vault: true,
          voids: id,
          void_reason: reason.trim(),
        }),
      );
    },
    { action: "personnel_archive", id: "void-" + id },
  );
}

export async function verifyVaultPayload(row,a,secret) {
  const bytes = new Uint8Array(await a.blob.arrayBuffer());
  if (backupKind(bytes) !== "encrypted")
    throw Error("Şifresiz dosya reddedildi");
  const decoded = await decodeBackup(bytes, () => secret);
  if (
    decoded.pid !== row.owner_id ||
    decoded.id !== row.id ||
    decoded.docNo !== row.doc_no ||
    decoded.category !== row.category ||
    decoded.date !== row.date ||
    decoded.expiry !== row.expiry_date ||
    stableStringify(decoded.linked) !== stableStringify(row.linked)
  )
    throw Error("Belge kapsamı uyuşmuyor");
  return decoded;
}

// Run before committing the user-selected backup. Keep keys in this invocation
// only. A split backup may carry its ciphertext in a later part.
export async function checkRestoredPayloads(data,attachments){
  const inputs=attachments.filter(a=>a.kind==="personnel_encrypted");
  if(!inputs.length)return;
  await authorize();
  const {promptDialog}=await import("../ui.js");
  let secret;
  for(const a of inputs){
    const row=data.documents.find(d=>d.personnel_vault&&!d.voids&&d.id===a.record_id&&d.vault_attachment===a.id);
    if(!row)throw Error("Bağlantısız özlük eki");
    if(secret){
      try{await verifyVaultPayload(row,a,secret);continue}
      catch{secret=null}
    }
    secret=await promptDialog("Özlük arşivi doğrulaması","Arşiv parolası · "+row.doc_no,"",{type:"password",hint:"Yalnızca bu geri yüklemede, dosyayı ve bağlı kaydı doğrulamak için kullanılır."});
    if(!secret)throw Error("Arşiv doğrulaması iptal edildi");
    await verifyVaultPayload(row,a,secret);
  }
  requireOwner();
}
