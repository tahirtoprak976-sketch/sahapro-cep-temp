# External invoiced work and original attachment transfer — draft

Scope: SOLO only, schema 8 unchanged. This adds an opt-in `SAHAPRO_INVOICED_WORK_V1` packet to the existing authenticated, encrypted chat-approved transport. No migration, central-sync change, model request, automatic publication, production database edit, payment or cash write.

## Accounting contract

- A reviewed external sales invoice, one physical work item and one verified original image/PDF are mandatory. The supported first scope is TRY, no withholding, one work, invoice date equal to work date.
- Explicit recent chat approval and a separate revocable phone permission (`invoice_enabled`) are required. Existing document/offset permission does not authorize invoice debits.
- An existing work can be targeted only by exact ID and current ISO revision, matching customer, vehicle, personnel, date, quantity, unit, work type and canonical price fields. Original description and source fields survive. The update strictly advances its revision.
- Unknown customers require explicit creation approval. No other new catalogue cards are allowed. Inactive/ambiguous vehicles or customers, fuel-barter customers and changed prices are rejected.
- The existing native finalized-claim accounting model is reused: one frozen claim locks the work and posts the invoice gross amount once. The attached invoice is a `Fatura` document linked to the customer and work. This does **not** issue an invoice or generate a signed PDF. The work is excluded from the new invoice queue and other active claims by the existing locks.
- Example (synthetic only): net 1,000 + VAT 200 = exactly one 1,200 customer debit, not 1,000 pending work plus 1,200 invoice debit. No receipt/payment is invented.
- Any existing invoice number/ETTN (including tombstones), original attachment hash, same-day customer work or independent positive customer debit stops automatic creation. Existing claims are never rewritten. Unresolved existing debit reconciliation remains manual review, not inferred attachment or cancellation.

## File and transaction integrity

- SHA-256, byte-based MIME/framing and safe filename checks use the existing attachment boundary. Original bytes are retained. SVG/HTML and mismatched hashes/MIME are rejected.
- Maximum encoded source is 500,000 characters to fit the existing operator envelope. Large files must be handled separately; originals are not silently recompressed.
- Validation precedes recovery backup. Backup includes existing records and attachments. A single journaled IndexedDB transaction rechecks permission, source revision, duplicates and accounting totals before writing customer (if approved), work, claim, customer movement, document, attachment and receipt.
- A changed packet with the same operation ID fails. An exact retry returns the existing receipt. Concurrent same-packet execution writes once; different operation IDs cannot bypass invoice identity checks.
- Errors after partial transaction writes roll back all stores. Revocation/lock during preflight prevents commit.

## Validation

All data in tests are synthetic; all browser runs block non-local requests.

- `tests/invoiced-work170.test.mjs`: strict approval/schema/date/financial/file gates; nonfinite/null inputs; duplicates/tombstones; exact existing-work mapping, revision and immutable source; native frozen accounting and invoice queue.
- `tools/e2e/invoiced_work170.py`: real Chromium/IndexedDB; default permission off, enable/revoke, injected write failure rollback, session revocation between preflight/commit, concurrent retries, changed-ID/content rejection, gross debit once, original backup bytes and existing-work binding.
- Existing browser suites run: `remote_actions125`, `customer_snapshot`, `finance_integrity`, `hakedis_pdf169`.
- Existing upgrade suite updated to the explicit candidate version/cache and extended to verify both new modules. Real v3.10.66 -> candidate v3.10.67 upgrade preserves old works, finalized claims, drafts, metadata and original attachment bytes, including offline reopen.
- Node: all root `tests/*.test.mjs` are run; detailed final counts are recorded in the PR validation summary.
- `historical-fuel-reporting` changes only the pinned release expectation from 3.10.66 to 3.10.67; its finance assertions are unchanged. `PERSONNEL_LEGAL_RELEASE.json` hashes the authorized candidate assets; no QA source snapshot is changed.

## Delivery limits

Draft only. No merge, Pages deployment, real Gemini call or physical Android test performed. No real customer/invoice data are in this repository or tests.

Actual customer import remains pending deployment, phone opt-in, latest phone-side duplicate checks, and access to the original invoice attachment as a file. A visible inline conversation image is not replaced by a fabricated PDF or test attachment. Only a verified phone `saved` receipt may be reported as completed.
