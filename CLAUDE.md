# CLAUDE.md: how to work on Mandi Desk AP

Read this first, every session. It is the permanent engineering protocol for this repository. The project owner does
not need to repeat these instructions.

## 0. Read before any change
1. `IMPLEMENTATION_STATUS.md`: what is done, partial, blocked.
2. `KNOWN_ISSUES.md`: open problems and blockers.
3. `DEVELOPMENT_PLAN.md`: architecture, data flows, roadmap, checklist.
4. `DATA_SOURCE_REGISTRY.md`: every data source and its status.
5. `TESTING_REPORT.md` and `ML_VALIDATION_REPORT.md`: last verified results.

## 1. Permanent rules
- Work inside the existing app; keep every working feature, user account and stored record.
- Follow existing conventions; reuse components (`web/src/components`), libraries (`web/src/lib`), SQL patterns
  (`supabase/*.sql`: RLS on every table, admin checks via `public.is_admin()`, change history via `public.log_change()`).
- No new dependency or architecture without a real need; write down why when one is added.
- Never: hardcode production prices; invent market observations, API responses, bag weights, conversion factors or
  ML metrics; simulate live data; mark unfinished work complete; suppress errors or weaken tests to get a green build;
  remove features without a genuine requirement; expose keys; run destructive production operations (deleting data,
  dropping tables, bulk updates of real records) without the owner's explicit approval in chat.
- Test mocks (Playwright routes, mocked sessions) are for tests only, never in the shipped app.

## 2. The stack and its commands (verified 18 Dec 2026)
| Part | Tech | Commands |
|---|---|---|
| Web/phone/desktop app | React 19 + TypeScript + Vite PWA (npm), Capacitor (Android/iOS), Electron (Windows/Mac) | `cd web && npm ci`, `npx vitest run`, `npx tsc --noEmit -p .`, `npm run build` (= `tsc -b && vite build`), `npm run preview` |
| Pipeline / models | Python 3.11, pandas, scikit-learn 1.9.1 (pinned), shap | `python pipeline/build_models.py --out web/public/data --fixtures web/src/lib/__fixtures__/forecasts.json` (needs `SUPABASE_URL`, `SUPABASE_ANON_KEY`) |
| Database / jobs | Supabase Postgres 17, RLS, RPCs, pg_cron, pg_net | SQL files in `supabase/`; apply through the Supabase connection (MCP `apply_migration`) or the SQL editor |
| Browser tests | Python Playwright, `tests/e2e/*.py` + `audit.js` (overlap / overflow check) | `tests/run_baseline.sh` (live site) or `tests/run_baseline.sh http://localhost:4173/` (local: `cd web/dist && python3 -m http.server 4173`) |
| CI / deploy | GitHub Actions `app.yml` (daily 20:30 IST + every push), `mac.yml`, `health.yml` (09:17 IST) | push to `main` (owner approves each push with a GitHub device code) |
| Lint | none configured | Type checking (`tsc`, strict) is the static check; do not claim lint results |

## 3. Every change follows this loop
**Before:** read the documents above; inspect the code, tables, RPCs and data contracts involved; list affected files;
run the baseline (`tests/run_baseline.sh`) or note the last recorded baseline; write a short checklist.

**During:** build every layer the feature needs: database (with RLS), API/RPC, validation, error handling, loading
and empty states, Telugu + English strings (`web/src/lib/i18n.tsx`, no duplicate keys), mobile layout, monitoring
(`pipeline/health_check.py` for anything scheduled), tests, documents. No buttons without a working action.

**After:** run and record: `npx vitest run`, `npx tsc --noEmit -p .`, `npm run build`, browser tests (English and
Telugu, 360 px, `audit.js` 0 issues), database checks (row counts, RLS with `set local role anon`), pipeline export
check ("largest difference from scikit-learn = 0"), secret scan of anything committed
(`eyJhbGciOi|sb_secret|ghp_|gho_|PRIVATE KEY`, plus the start of the data.gov.in key, which is kept outside the repo). After deploy, re-run the affected browser tests on the
live site and check the GitHub Actions run.

**When a test fails:** find the root cause; decide whether it is new or pre-existing; fix it within scope; re-run the
failed test and its neighbours; record anything unresolved in `KNOWN_ISSUES.md`. Do not retry the same failed approach;
if something needs credentials, infrastructure or approval, write down the exact blocker and continue other work.

## 4. Reporting: evidence only
Every report lists files changed, commands run, test counts, API/database checks, model metrics where relevant,
remaining issues and external dependencies. Status words:
**PASS** tested and verified · **PARTIAL** built, not fully verified · **FAIL** tested and failed ·
**BLOCKED** needs something unavailable · **NOT TESTED** · **NOT APPLICABLE** (say why).
NOT TESTED and BLOCKED are never PASS.

## 5. Farmer UI rule
Farmers see a few plain answers in large text, Telugu or English, on a phone. New intelligence appears only as a better
number or one short sentence on an existing card. No dashboards, technical words, extra settings or repeated questions
for farmers. Detail belongs in Admin.

## 6. Live data rule
Each integration: scheduled update, source shown, observation date kept (not just fetch time), validation, history
stored, retries, monitoring in `health_check.py`, freshness check, original unit kept. "The API answered" is not "the
data is live": check the newest observation date. Prices of another day, another state or the whole crop are always
labelled as such.

## 7. ML rule
Production numbers come only from trained models with known inputs, the build's data, and a passed walk-forward test
against "no change" and the seasonal guess (`pipeline/build_models.py`, `short_term.py`, `MODELS.md`). No random or
hardcoded predictions, no made-up confidence. Untested horizons are hidden. Record results in `ML_VALIDATION_REPORT.md`.

## 8. Between phases
Start: read the documents, check unfinished dependencies. End: update `IMPLEMENTATION_STATUS.md`, `TESTING_REPORT.md`,
`KNOWN_ISSUES.md`, the checklist in `DEVELOPMENT_PLAN.md` (and the registry / ML report when touched), and say whether
the next phase can proceed.

## 9. Repository facts worth knowing
- Secrets: data.gov.in key only in Supabase `private.config`; anon key is public by design (RLS protects data).
- Commits: author `shreyashsp25 <shreyashsp25@users.noreply.github.com>` (never a personal e-mail).
- The owner's Mac holds the commit clone (`~/repo` in the device shell) and a Desktop copy (`git pull --ff-only` after each push).
- Supabase API roles refuse `DELETE`/`UPDATE` without `WHERE` (write `where true` when meant).
