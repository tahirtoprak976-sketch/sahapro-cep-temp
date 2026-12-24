# SAHAPRO SOLO — 24.12.2026 debug candidate (TEST ONLY)

Base: ca8160b532ae267d073dd94d2e5c9573c7816316 (gh-pages, v3.10.75). Candidate v3.10.78; schema stays 8. No live database, live website operation, business backup, paid provider call, deployment or merge. This is a separate test candidate, not a release decision.

## Reproduced and addressed
- Simple customer claim PDF: actual Unicode PDF generator reproduced 2 pages/764396 bytes on the old sample; compact landscape layout produces 1 page/763110 bytes (same text and financial totals, two signature labels; larger claims still paginate). Text size is preserved. Existing one-page browser assertion not weakened.
- Quote: missing fuel, dump or labor/other costs previously allowed suggested sell prices and alleged profit. Missing costs now block profit, loss floor, quote creation and sharing, including assistant answer. History remains context. Invalid inputs are guarded. Per-trip fuel no longer masquerades as per-ton fuel; explicit same-unit evidence or manual entry is required.
- Site collection and cost: selected read-only finance logic from draft #354 (dc260cff5edf37f21e3d306de429c6d6e122cc94), with duplicate allocation and exact customer/site scope guards. One receipt is not attributed to both sites; only validated explicit allocation to a finalized single-site claim is shown; customer total remains separately available. Missing fuel price/rate, labor, cost or income evidence suppresses profit/margin. Existing records are not redistributed.
- Home: daily actions follow the heading, field inbox stays available, explicit assistant link restored. Original browser ordering and visibility assertion retained (browser not locally available).
- WhatsApp: selected source guards and loopback tests from #355 (6ac2df899fb5d1d04333b9d40e5c1e799740b640); same local source key, legacy fuel exact-source detection, material confirmation before any selected write, manifest credentials. Their browser tests are queued for this exact integrated candidate, not claimed passed locally.
- Six stale v3.10.64 upgrade expectations and other current target/cache references updated to the explicit new candidate; baseline versions, record preservation, cached byte comparisons and offline assertions retained. New cache key and source-hash manifest. No new schema/stores.

## Local evidence
- Original source: 429 Node tests invoked, 426 passed; 3 publication tests not executable because real encrypted-envelope directories and historical QA tree were excluded from the isolated checkout. No business envelope was read.
- Integrated candidate: 436/436 Node tests passed; zero failed/skipped in the selected synthetic suite. Ten new checks: PDF (2), quote (4), site (3), home source (1). Existing day-summary expectation revised explicitly to require no unsafe suggestion on missing costs, and the explicit APP_VERSION assertion updated. Original financial and persistence checks retained.
- JS syntax and Python syntax checked, source fingerprint 202 files verified; 325 offline asset modules check passed. Browser suite cannot run locally: chromium launcher exists but executable target is missing. Saha tests blocked by missing package @electric-sql/pglite; offline npm install lacked cached ws package. Not application-failure evidence.
- Actual Android, genuine WhatsApp/Gemini, PostgreSQL end-to-end, service-worker installed upgrade, test branch official GitHub CI, all publication checks remain unverified on this exact SHA until completed.

## Acceptance
Draft only. Do not merge, deploy, open against live data or apply patch to an active installation. Confirm exact candidate SHA's read-only CI and physical TEST phone before release; keep existing production and existing #353/#354/#355 drafts untouched. No claim that all latent bugs have been found.
