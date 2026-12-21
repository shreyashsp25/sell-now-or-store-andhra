#!/usr/bin/env bash
# Baseline tests for Mandi Desk AP. Run before and after every change; all must pass.
#   tests/run_baseline.sh                 -> unit tests + type check + browser tests on the live site
#   tests/run_baseline.sh http://localhost:4173/   -> browser tests on a local build (cd web/dist && python3 -m http.server 4173)
# Needs: Node 20+, Python 3.11+, `pip install playwright && playwright install chromium`.
# The browser tests never write to the real database: logged-in screens use a mocked session (test_loggedin.py).
set -u
URL="${1:-https://shreyashsp25.github.io/sell-now-or-store-andhra/}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
fail=0
echo "== Unit tests and type check (web)"
(cd "$ROOT/web" && npx vitest run && npx tsc --noEmit -p .) || fail=1
echo "== Browser tests on $URL"
cd "$ROOT/tests/e2e"
for t in e2e2.py test_guest.py test_storage.py test_variety.py test_picker.py test_units.py test_market.py test_board.py \
         test_ask.py test_unitsize.py test_translit.py test_short.py test_jump.py test_loggedin.py test_names.py test_help.py \
         test_wxlive.py test_varpicker.py test_catalogue.py test_units_verify.py test_master.py test_providers.py test_finder.py test_quantity.py test_outlook.py test_outlook_kinds.py test_signals.py test_journeys.py layout.py; do
  out=$(timeout 600 python3 "$t" "$URL" 2>&1)
  line=$(echo "$out" | grep -E "SUMMARY|TOTAL ISSUES|^PASS verus|^FAIL" | tr '\n' ' ')
  echo "$t: $line"
  echo "$out" | grep -qE "^FAIL|failed \[[^]]|TOTAL ISSUES: [1-9]|Traceback" && fail=1
done
[ $fail = 0 ] && echo "BASELINE: ALL PASSED" || echo "BASELINE: SOMETHING FAILED (see above)"
exit $fail
