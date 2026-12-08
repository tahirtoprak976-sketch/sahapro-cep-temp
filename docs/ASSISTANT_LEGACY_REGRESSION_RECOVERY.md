# Legacy regression recovery — PR #331

Status: **PARTIAL**. Local target result: **16/16**. Remaining: none in this targeted inventory.

Initial CI at `82f12448f45f884db16f117262b57189a3748d04` succeeded ([run 47886813281](https://github.com/tahirtoprak976-sketch/sahapro-cep-temp/actions/runs/47886813281)). During work, remote head advanced to `939097fe0c4aa35d4391471368d0c04d86361b3d`; its exact photo repair, service worker and release hashes were preserved. The final diff against that parent changes tests/helpers/documentation only. No merge, deployment, schema or owner data changes. PR remains draft.

## Per-file inventory

| File | Local result | Root cause / preserved contract |
|---|---|---|
| `bos_sonuc.py` | PASS | Hidden refine preference is exercised through its change event; empty-result fallback, source evidence and no-write assertions remain. |
| `critic_photos.py` | PASS | Real repair-before-validation race fixed by concurrent upstream 939097f, preserved verbatim. Added delayed-digest source-edit negative regression; exact attachments, revoked packets and 20/21 limits retained. |
| `denetim.py` | PASS | Wait for current assistant route, explicitly clear prior request files, open quantity details before user edits. VAT0, stale edits, duplicate receipt, signature, budget and concurrent-write predicates retained. |
| `field_stream.py` | PASS | Open the actual stream-filter details, rather than the first unrelated summary. Pagination, quantity, offline and read-only checks retained. |
| `gorunum.py` | PASS | Exercise current home day/actions instead of retired hero. Assert normal API rejects invalid historical date, then inject that one legacy TEST row on a separate native IDB connection; no product guard bypass. |
| `geri_donus.py` | PASS | Explicit contract migration: ancient schema7 application must refuse schema8 with VersionError, not open/write it. Actual SW downgrade/return, exact record/meta/draft/attachment preservation, rejected forged driver and owned undo checked. Old unsafe legacy-write expectations replaced; not claimed as historical backwards compatibility. |
| `is_pano.py` | PASS | Install explicit isolated TEST catalog and declare fixture tonnage_scope=per_trip; original labour, collection, income, cost and profit expectations unchanged. |
| `research_integrity.py` | PASS | Valid PNG/PDF fixtures with real SHA256 and clean static restore target avoid competing app bootstrap writes. Thirty atomic snapshot interleavings, partitioned/encrypted restore, archive uniqueness and update protection retained. |
| `review_consistency.py` | PASS | Current home priority/source routes, explicit period and VAT/confirm UI. Explicit contract migration: stale/claim-linked group is rejected atomically, not partially updated. Added separate positive unlinked 201-TL explicit-confirmation case. Zero, claim locks, fresh jobs and all unrelated stores protected. |
| `sim.py` | PASS | Resolve TEST personnel by IDs, wait for composer, clear independent request files. Current annual leave workflow uses confirmed synthetic opening, explicit approval or unapproved draft; never manufactures signed document. Legacy rejected-form expectation is replaced by draft-not-effective protection, disclosed as contract migration. Tank invoice is deliberately unselected first; user explicitly chooses date, new delivery, supplier and credit terms before selecting/saving. 90.19 unit price, 450950 gross and exactly one source attachment remain required. |
| `ses.py` | PASS | Explicitly clear retained attachment before independent local voice query. Recording consent, speech activation and cancellation checks retained. |
| `t105.py` | PASS | Valid synthetic PDF; explicitly verify pre-repair integrity findings, then zero remaining errors. No financial threshold changes. |
| `ultimate.py` | PASS | Current overview route and Tools disclosure, valid PNG, await thumbnail validation. Original quantities, financial totals, local API count and offline assertions retained. |
| `ultimate_offline.py` | PASS | Wait for attached guide within collapsed Tools; real SW offline data and amounts unchanged. |
| `yedek_matris.py` | PASS | Isolated TEST source catalog and valid incompressible PDFs replace random bytes mislabeled PDF. Wrong set/order/truncation/mutation/replay and exact restore predicates retained. |
| `yonetim.py` | PASS | Current home priorities and 14-day overview/source navigation. Fuel account uses customer account route. Original 1575/525/1050 litre balance, separate units, no API/write and mobile checks retained. |

## Evidence and limits

- These 16 are standalone legacy files, not named steps in the existing official CI workflow. The new loopback runner makes their full inventory reproducible; it does not silently add a publication/deployment job.
- All 257 Node files passed again against the preserved upstream product. Full per-file exits/durations and target output hashes are in the accompanying JSON. A printed failed legacy check is treated as a failure even when a historical script exits zero.
- The target baseline inventory contains 16 failures. The exact unchanged original photo repair case failed before and passed after repair. Other tests primarily restore valid isolated fixtures/current navigation, not a claimed new product algorithm. Initial diagnostics were run sequentially over a working checkout; this is not represented as an immutable all-file old/new product comparison.
- Delayed crypto validation plus editing the composer proves repaired photos cannot auto-process changed source or write a work. Existing exact-file mapping, revoked-source refusal and 20/21 limits remain.
- Three explicit legacy contract migrations are disclosed, not hidden: schema7 downgrade refusal replaces unsafe old-writer compatibility; atomic linked/stale price rejection replaces partial completion; modern annual-plan approval/draft replaces retired legacy rejection UI. A draft is not described as rejected or signed. No commercial/HR safety gate was weakened.
- Clean restore targets use a static loopback page before loading the application, avoiding test-induced bootstrap writes during restore preview. A superseded research run hit RESTORE_STALE and failed correctly; the corrected target passed without retrying or ignoring that safety error.
- Installed 82f1244 → final upstream reselect165 upgrade preserved every snapshot field, original attachment byte and draft; all cached modules matched current files; offline reopening passed. An attempted identical-asset 939097f → 939097f update correctly had no new waiting worker and is not counted as a passing upgrade.
- Gold 20 messages/38 expected cards, frozen replies and scoring were not modified. Frozen: 15/38 ready, 12 unnecessary questions; local/offline: 26/38, 1 unnecessary question. Three unproven fields remain review-only; missing/extra cards, silent errors and missed mandatory questions remain zero. These are not real Gemini results.
- No real Gemini requests, API keys, physical Android, owner database, business schema, central synchronization or remote-record infrastructure used/changed. Local elapsed durations reflect concurrent synthetic execution; no model accuracy or speed improvement is claimed.
- Diagnostic-only temporary copies with 0/1 day were used to locate legacy UI problems. Their deliberately absent photo/work preconditions failed as expected; they are not delivered, not counted as passing tests and never replace the full three-day seed7 case.
- Full 216 independent browser files were not rerun locally this turn. Prior official CI success belongs to its exact SHA. New-head official CI is pending until confirmed. Global Phase2 still has the three evidence blockers, so REVIEW_READY_DRAFT is not asserted.

## Reproduce

Start the repository on `http://localhost:8841/`, then run `CHROMIUM_PATH=/usr/bin/chromium python tools/run-legacy-regressions.py`. The runner executes all 16 with seed7 for sim, two workers and independent logs; its 20-minute subprocess ceiling does not change the application 90-second or budget/cancel gates.

Commit and final CI links will be recorded in the draft PR body; the report is part of that same commit.
