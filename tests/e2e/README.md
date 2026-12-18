# Browser tests

Playwright (Python) tests of the farmer screens, in English and Telugu, at a 360 px phone width.
Run all of them with `tests/run_baseline.sh` (see the top of that file). Each prints `SUMMARY n of n` or `FAIL …`.

- `audit.js`: checks no text overlaps or sticks out of its card (used by most tests).
- Tests read live prices from Supabase; weather and logged-in screens are mocked, so nothing is written to the real database.
- Data-dependent checks (which variety has a price today) can change with the market; a failure there means "look", not
  necessarily "broken".
