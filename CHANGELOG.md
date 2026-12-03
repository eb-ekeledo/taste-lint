# Changelog

## 2.1.0 (2026-12-03)

- **Pattern checks**, a new scored category for the mistakes that make AI-made screens look unfinished. Forms: placeholder used as the label, more than one filled button, error far from its field. Nav: mixed icon sizes and styles, word badges, an active item marked several ways, Settings mid-list. Lists: repeated row labels, ragged amounts, a colour for every status, rows as separate cards. `--no-patterns` turns them off.
- **Works without a DESIGN.md**: checks contrast and patterns only, and says so.
- Weights are now colour 20, type 20, spacing 15, radius 10, contrast 15, patterns 20. Pattern problems are shown first on the report card.
- Look pass gains an "extras" line: what nobody reads and can be cut.
- Examples: `examples/patterns` (AI draft and fixed copy), checked in `scripts/check.js`.

## 2.0.0 (2026-11-16)

- **Line height and letter spacing** are now checked against `typography`, wherever the token at that size defines them.
- **`--widths 375,1280`**: phone and desktop in one run. Problems that only happen at one width are labelled with it. Evidence crops come from the widest width that shows the problem.
- **Ignore list**: anything inside `[data-taste-lint-ignore]` is skipped; `--ignore "<selector>"` for widgets you can't mark.
- **Token references** like `"{colors.accent}"` are resolved, including chains. Broken ones are printed and listed under `designWarnings`.
- Report card shows up to 24 problems (was 12), and the report no longer records your machine's file paths.
- Examples: drifted page gains letter-spacing, line-height and phone-only spacing drift, plus an ignored chat widget. 13 planted problems, all found.

## 0.1.0 (2026-11-12)

- First release: measure pass (colour, type, spacing, radius, contrast), report card with evidence crops and fixes, look-pass rubric, /taste-lint command with safe fixes, clean and drifted examples, checks.
