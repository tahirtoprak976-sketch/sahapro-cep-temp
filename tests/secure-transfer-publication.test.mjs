// Privacy guard: accidentally committed source packages/keys must never be served as transfer files.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { TRANSFER_FORMAT, MAX_TRANSFER_FILE, createRecipient, recipientCode, sealTransfer, openTransfer } from "../js/secure-transfer.js";
const root = mkdtempSync(join(tmpdir(), 'TEST-transfer-publication-'));
const dir = pathToFileURL(root + '/');
try {
const now = Date.parse('2026-11-04T12:00:00Z');
const recipient = await createRecipient();
const pkg = {format:'SAHAPRO_HISTORY_V1',title:'TEST publication',rows:[{row_id:'TEST-publish',kind:'work',date:'2026-11-04',customer:'TEST customer',vehicle:'TEST vehicle',work_type:'Moloz Nakliye',quantity:2,unit:'Sefer',unit_price:100,settlement_status:'unbilled_unpaid'}]};
const sealed=await sealTransfer(pkg,recipientCode(recipient),{now});
writeFileSync(new URL(sealed.id+'.json',dir),sealed.bytes);
assert.equal((await openTransfer(sealed.bytes,recipient,{now})).pkg.rows[0].row_id,'TEST-publish');
let files = 0;
for (const name of readdirSync(dir)) {
  if (name === "README.md") continue;
  assert.match(name, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.json$/, "Yalnız şifreli UUID aktarım dosyaları yayımlanabilir: " + name);
  const raw = readFileSync(new URL(name, dir));
  assert.ok(raw.length <= MAX_TRANSFER_FILE);
  const p = JSON.parse(raw);
  assert.equal(p.format, TRANSFER_FORMAT);
  assert.equal(p.id + ".json", name);
  assert.deepEqual(Object.keys(p).sort(), ["format", "id", "recipient", "suite", "created_at", "expires_at", "public_key", "salt", "iv", "ciphertext"].sort());
  for (const value of Object.values(p)) assert.equal(typeof value, "string");
  for (const field of ["public_key", "salt", "iv", "ciphertext"]) assert.match(p[field], /^[A-Za-z0-9_-]+$/);
  assert.match(p.recipient, /^[0-9a-f]{64}$/);
  assert.equal(p.suite, "ECDH-P256-HKDF-SHA256-AES256GCM");
  files++;
}
assert.equal(files,1,'Nonempty synthetic publication must be validated');
console.log(`secure-transfer-publication TEST OK (${files} freshly generated encrypted envelope; real publication not read)`);
} finally { rmSync(root,{recursive:true,force:true}); }
