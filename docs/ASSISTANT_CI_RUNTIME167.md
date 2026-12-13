# CI runtime recovery167 — 13 December 2026

Status: PARTIAL. Same draft PR331; no merge, deployment or publication. Parent: `768444b8355ce32426aa0318a9d4fa9a651f8ffa`.

## Verified failure, not a green inherited result

[Run48763870941](https://github.com/tahirtoprak976-sketch/sahapro-cep-temp/actions/runs/48763870941): synthetic-regression SUCCESS; recovered-legacy-regression FAILURE (job149910477912). Artifact16513495175 has SHA256 `daf8cf54b8ebced00760f4473ea32c38128a163dd87eeb4cfd764f2ce2bb5f01`.

Seven legacy files passed. Eight failed before app startup: bos_sonuc, gorunum, geri_donus, is_pano, ses, t105, yedek_matris, yonetim. They ignored CHROMIUM_PATH and requested an absent Playwright bundled headless shell. A local cached browser had concealed this CI integration omission.

sim.py failed separately after299.517s: the third-day driver transfer waited for the assistant composer after goto+reload, a fixed delay and a one-shot PIN check. The captured body was empty. This artifact alone does not prove an application boot root cause or financial defect. Its unscoped data-msg selector also matched the PIN status element. Both flaws are removed from the harness without changing app authentication.

## Changes and non-changes

- support/browser_runtime.py selects the explicitly installed Chromium, fails for an invalid configured binary and preserves media options. Eight legacy launch calls now use it. No bundled-browser download hides a missing executable.
- sim.py navigates once, waits for either the actual PIN gate or ready composer, unlocks using the real TEST PIN, then waits for ready composer and enabled Read. No retries, longer timeout, disabled PIN, disabled service worker or removed business assertion. Composer selectors are scoped to the screen textarea.
- legacy_runtime167.py tests an intentionally delayed synthetic gate with exactly one navigation, then10 PIN-protected navigations in the actual app with a unique TEST database. Synthetic gate evidence is distinct from actual application PIN evidence. Before/after dumpAll is equal; no model request or Save.
- Four unit tests cover configured binary, missing binary, media args and duplicate sandbox flags. CI forces an empty Playwright cache, and requires the new smoke before all16 legacy cases and the existing two confirmation scenarios.
- No production JS, SW, manifest, schema8, financial gate, main50-minute CI job, gold fixture, oracle or scorer changes. The recovered job retains20 minutes and pipefail. DRAFT-ONLY, real PIN, explicit Save, claims, duplicate/ticket protections and API budgets remain intact.

## Verification

Local results: **16/16 legacy files**, **259/259 Node files (388 tests, zero failed/skipped)**, **2/2 confirmation scenarios**, and the browser/PIN smoke all passed. sim.py additionally verified 18 works, 6 fuels, 9 attachments, 4160 L tank stock, 25000 collection and151200 claim posting, two-tab single write, zero health errors and byte-equal encrypted-backup restore. Machine-readable results and226 source hashes are in ASSISTANT_CI_RUNTIME167_TESTS.json. Only completed tests are recorded as passing. The final source SHA and new CI result must be checked independently; the parent main-job success is not proof of new-head CI success.

## Remaining boundaries

The three initially unproven fields remain held (r09 customer; r17 materials). This test-harness delivery does not improve the 26/38 local or15/38 frozen score and does not invent missing facts. Physical Android and real Gemini were not tested. This Cloud machine exposes neither adb nor a USB device bus. After both CI jobs are green, use a backed-up, isolated Android TEST installation for the existing upgrade/offline/driver/financial scenarios. No production restore or publication is authorized by that test plan.

## Android TEST exit checklist (not executed)

1. Verify both jobs for the exact new head, retain their artifacts; stop on a failure.
2. Use a separate browser profile/device TEST database populated only by synthetic fixtures. Retain a before dump and attachment hashes; never import the owner's backup into this Cloud environment.
3. Verify PIN/cold start, installed offline launch and prior-to-candidate upgrade. Compare record/draft/attachment snapshots byte-for-byte.
4. Replay synthetic signed driver transfers, duplicate resend and two-tab claim protection. Verify work/fuel counts, financial totals and invalid-number rejection.
5. Exercise unknown customer/material questions and manual edits. Answering must not select cards, save records or create rules; Save requires an explicit TEST approval.
6. Retain results and device/browser versions. Failure blocks further readiness. This checklist authorizes neither Gemini calls nor production writes, merge or Pages deployment.
