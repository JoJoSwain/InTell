# Lane A · M8-B slice 1 report — Chronicles cards & screen

## Summary
ADR 0011 simple/full cards, grove-grouped Chronicles screen, `seen_at` device migration, gated dev gallery, and type-line options A/B/C for Jordan.

## PR
- [#83](https://github.com/JoJoSwain/InTell/pull/83) · branch `a/m8b-cards` · head `b7a1be0`

## Bold type line (default = A until Jordan picks)
Screenshots (gitignored under `local/m8b-cards/`):
- `local/m8b-cards/type-line-A-faux-bold.png`
- `local/m8b-cards/type-line-B-companion-mock.png`
- `local/m8b-cards/type-line-C-no-bold.png`
- Full sheet: `local/m8b-cards/type-line-all.png`

## Tests (local)
- `@intell/mobile`: 62 suites / 266 tests / 6 snapshots
- Geometry @ 80/110/360; state; a11y; reduce-motion contracts; migrate `seen_at`

## Out of scope
Lane B bubble earn UI; new fonts/packages.
