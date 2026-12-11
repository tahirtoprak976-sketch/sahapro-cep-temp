# Scoped material confirmations and legacy CI — PR #331

**PARTIAL**. Parent `7ffb389672fe3f0dc4e868a77c8ff1b0c9138726` CI [48164107995](https://github.com/tahirtoprak976-sketch/sahapro-cep-temp/actions/runs/48164107995) completed successfully, verified 11 December 2026. The branch remains draft and unmerged. No Pages deployment, live publication, real Gemini request, physical Android or owner database access.

## Concrete defect and change

When the user filled an unproven material directly on a work card, `mountConfidenceInputs` updated ordinary existing confidence fields but did not clear `sourceNeedsMaterial`. Material had no initial confidence entry. `assistantQuestions` therefore continued to include that manually completed card in a common material question. Its next answer could overwrite the user's value.

`js/assistant-confidence-ui.js` now records the explicit material edit as temporary user evidence and synchronizes the missing-material flag for trip work. Empty/whitespace-only material restores the required question and unknown confidence. The common answer targets only the remaining empty card; quantity, date, customer, description and other work cards stay unchanged. No card is auto-selected and nothing is saved. This changes neither parser guesses nor the model's authority.

The same final browser regression with the original confidence UI module from the parent fails at the target-count assertion. With the candidate module both scenarios pass: common answer for two unresolved works; manual material/description preserved while only the second card is answered. Clearing the manual material restores one required question with unknown confidence. This is an isolated-module old/new proof, not a claimed full old-application run; module/test hashes and outputs are in the JSON.

The customer candidate in r09 is still blank and unchecked until the user explicitly chooses an existing TEST customer. That answer affects only its customer field. Neither material answers nor customer selection create a customer, persist a rule, call the model again or write business records.

## CI decision

The recovered 16 legacy files were previously standalone and not executed by the official workflow. `recovered-legacy-regression` adds a separate read-only job to the same workflow. It checks out the exact commit without stored credentials, uses the existing pinned Linux browser dependencies, runs the entire 16-file inventory (sim seed7), then the new confirmation UI test. Logs and source fingerprints are retained even after failure. There is no deploy step or write permission.

The existing 50-minute job and all of its steps are unchanged. The new job has its own 20-minute limit; the application's 90-second, budget, cancellation and explicit approval gates do not change. The runner rejects printed failed checks even when an old script exits zero. Four mocked-process tests prove full inventory/seed, printed failure, nonzero exit and timeout behavior; no actual browser/API call is used by those runner unit tests.

## Validation

| Check | Result |
|---|---|
| Every Node test file | 258/258 passed |
| Full recovered legacy inventory, final sealed source | 16/16 passed |
| New confirmation browser test | 2 scenarios, no business/customer/rule writes; no additional answer API calls |
| Existing context111, questions101, confidence100, source-integrity161 | 4/4 files passed |
| Installed parent → candidate upgrade | Schema8, exact snapshot preservation, original attachments/drafts; 28 cached modules byte-equal; offline pass |
| Workflow YAML and each new shell step | Parsed / bash syntax valid; read-only permissions; existing timeout50 preserved |
| Application/test bytes throughout final legacy suite | Unchanged; all source checksums passed |

The additional upgrade assertion checks `assistant-confidence-ui.js` in the real installed worker cache. The worker cache suffix is now `reselect165-confirm166`; APP_VERSION and schema8 are unchanged. Release hashes include the modified UI module. The primary SAHAPRO project, central synchronization, remote record infrastructure, claim/signature/duplicate/financial protections and golden fixture/response/scorer files remain unchanged.

## Remaining evidence limits

Initial frozen batch remains 15/38 ready and 12 unnecessary questions; initial local/offline remains 26/38 and one oracle-labelled unnecessary question. The same three initial fields are still held for review: r09/1 customer; r17/1 and r17/2 material. Source text and approved runtime rules do not establish those values. The new test proves safe explicit completion, not automatic correctness or a zero-error oracle score. Missing/extra cards, silent wrong and missed mandatory questions remain zero.

The complete current set of 217 Python browser files was not rerun locally in this continuation. Parent official CI success belongs only to that SHA; the new delivery's two jobs must pass separately. No REVIEW_READY_DRAFT assertion is made. Real Gemini and physical Android require a separately authorized pilot. Commit SHA and exact new CI link are recorded in the draft PR body; this report belongs to that commit.

## Changed files

- `js/assistant-confidence-ui.js`: scoped explicit material evidence, including empty-value reset.
- `sw.js`, `docs/PERSONNEL_LEGAL_RELEASE.json`: atomic cache identity and approved file hashes.
- `.github/workflows/import-review-notes-ci.yml`: separate read-only legacy/confirmation job; original job retained.
- `tools/e2e/assistant_unknown_confirmation166.py`: no-write and manual-field preservation UI regressions.
- `tests/legacy-regression-ci166.test.mjs`, `tests/legacy-regression-runner166.py`: failure/timeout/inventory checks for the CI runner.
- `tools/e2e/upgrade_hybrid162.py`: additionally verify the changed confidence UI module in the installed cache.
- `docs/ASSISTANT_BATCH_INTELLIGENCE_PHASE2.md`: pointer to this dated continuation; historical results retained.
- This report and its TESTS.json: exact local results, limits and source proofs.
