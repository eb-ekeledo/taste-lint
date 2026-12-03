#!/usr/bin/env node
/*
 * Correctness checks for taste-lint. Run: node scripts/check.js
 * - The clean example scores 95 or more and exits 0.
 * - The drifted example: all 13 planted problems found (one only at 375px), at most 1 other finding, exits 1.
 * - Elements marked data-taste-lint-ignore are never reported.
 * - Patterns: the AI-draft example trips all 12 pattern checks and nothing else in that category; the fixed copy trips none and scores 95+.
 *   --no-patterns turns the category off.
 * - DESIGN.md token references ({colors.accent}) resolve, and broken ones are reported.
 * - Two runs give identical findings and scores. Each run takes under 60 s.
 * Writes reports to examples/<name>/report.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const ex = path.join(root, 'examples');
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) passes++; else { fails++; console.log('  FAIL ' + m); } };

function run(name, out, file = 'index.html', extra = []) {
  const t0 = Date.now();
  const r = spawnSync('node', [path.join(__dirname, 'measure.js'), '--design', path.join(ex, 'DESIGN.md'), '--html', path.join(ex, name, file), '--out', out, '--widths', '375,1280', ...extra], { encoding: 'utf8', cwd: root });
  const secs = (Date.now() - t0) / 1000;
  const report = JSON.parse(fs.readFileSync(path.join(out, 'report.json'), 'utf8'));
  return { status: r.status, report, secs };
}

const clean = run('clean', path.join(ex, 'clean', 'report'));
console.log(`clean: ${clean.report.score}/100, ${clean.report.findings.length} findings, ${clean.secs.toFixed(1)}s`);
ok(clean.report.score >= 95, `clean scored ${clean.report.score}, needs 95+`);
ok(clean.status === 0, `clean should exit 0, got ${clean.status}`);
ok(clean.secs < 60, `clean took ${clean.secs}s`);

const drift = run('drifted', path.join(ex, 'drifted', 'report'));
const seeded = JSON.parse(fs.readFileSync(path.join(ex, 'drifted', 'expected.json'), 'utf8')).seeded;
const found = (s) => drift.report.findings.some((f) => f.category === s.category && f.value === s.value);
const missed = seeded.filter((s) => !found(s));
const extra = drift.report.findings.filter((f) => !seeded.some((s) => s.category === f.category && s.value === f.value));
console.log(`drifted: ${drift.report.score}/100, ${seeded.length - missed.length}/${seeded.length} planted found, ${extra.length} other, ${drift.secs.toFixed(1)}s`);
for (const m of missed) ok(false, `missed planted ${m.category} ${m.value}`);
for (const s of seeded.filter((x) => x.widths)) {
  const f = drift.report.findings.find((y) => y.category === s.category && y.value === s.value);
  ok(f && JSON.stringify(f.widths) === JSON.stringify(s.widths), `${s.value} should be found only at ${s.widths}px, got ${f && f.widths}`);
}
const ignored = JSON.parse(fs.readFileSync(path.join(ex, 'drifted', 'expected.json'), 'utf8')).ignored || [];
for (const r of [clean.report, drift.report]) for (const i of ignored) ok(!r.findings.some((f) => f.category === i.category && f.value === i.value), `ignored element reported: ${i.value}`);
if (!missed.length) ok(true);
ok(extra.length <= 1, `too many other findings: ${extra.map((f) => f.detail).join('; ')}`);
ok(drift.status === 1, `drifted should exit 1 (below threshold), got ${drift.status}`);

const again = run('drifted', path.join(require('os').tmpdir(), 'taste-lint-repeat'));
const strip = (r) => JSON.stringify({ s: r.score, f: r.findings.map((f) => [f.category, f.value, f.count]) });
ok(strip(again.report) === strip(drift.report), 'two runs gave different results');

// Pattern checks: forms, nav and lists.
const before = run('patterns', path.join(ex, 'patterns', 'report-before'), 'before.html');
const after = run('patterns', path.join(ex, 'patterns', 'report-after'), 'after.html');
const planted = JSON.parse(fs.readFileSync(path.join(ex, 'patterns', 'expected.json'), 'utf8')).seeded;
const pat = (r) => r.findings.filter((f) => f.category === 'patterns');
const pMissed = planted.filter((s) => !pat(before.report).some((f) => f.value === s.value));
const pExtra = pat(before.report).filter((f) => !planted.some((s) => s.value === f.value));
console.log(`patterns before: ${before.report.score}/100, ${planted.length - pMissed.length}/${planted.length} planted found, ${pExtra.length} other · after: ${after.report.score}/100, ${pat(after.report).length} pattern findings`);
for (const m of pMissed) ok(false, `missed pattern ${m.value}`);
ok(!pExtra.length, `unexpected pattern findings: ${pExtra.map((f) => f.detail).join('; ')}`);
ok(before.status === 1, `before should exit 1, got ${before.status}`);
ok(!pat(after.report).length, `after should have no pattern findings: ${pat(after.report).map((f) => f.detail).join('; ')}`);
ok(after.report.score >= 95 && after.status === 0, `after scored ${after.report.score}, needs 95+`);
for (const r of [clean.report, drift.report]) ok(!pat(r).length, `pattern finding on a token example: ${pat(r).map((f) => f.detail).join('; ')}`);
const off = run('patterns', path.join(require('os').tmpdir(), 'taste-lint-nopat'), 'before.html', ['--no-patterns']);
ok(!pat(off.report).length && !('patterns' in off.report.categories), '--no-patterns should skip the category');

// No DESIGN.md: contrast and patterns only, still graded.
const bare = spawnSync('node', [path.join(__dirname, 'measure.js'), '--design', path.join(require('os').tmpdir(), 'no-such-DESIGN.md'), '--html', path.join(ex, 'patterns', 'before.html'), '--out', path.join(require('os').tmpdir(), 'taste-lint-bare')], { encoding: 'utf8', cwd: root });
const bareReport = JSON.parse(fs.readFileSync(path.join(require('os').tmpdir(), 'taste-lint-bare', 'report.json'), 'utf8'));
ok(bare.status === 1 && Object.keys(bareReport.categories).join() === 'contrast,patterns' && pat(bareReport).length === planted.length, 'without DESIGN.md it should still run the pattern checks');

// Token references in DESIGN.md.
const { load } = require('./design-md.js');
const d = load(path.join(ex, 'DESIGN.md'));
ok(d.raw.components['button-primary'].backgroundColor === '#C2410C', 'button-primary backgroundColor should resolve to #C2410C');
ok(d.raw.components['button-primary'].rounded === '10px', 'button-primary rounded should resolve to 10px');
ok(d.broken.length === 0, 'example DESIGN.md should have no broken references');
const tmp = path.join(require('os').tmpdir(), 'taste-lint-refs.md');
fs.writeFileSync(tmp, '---\nname: Refs\ncolors:\n  ink: "#111111"\n  text: "{colors.ink}"\n  link: "{colors.blue}"\ntypography:\n  h1:\n    fontFamily: Inter\n    fontSize: 32px\n    lineHeight: 40px\n    letterSpacing: -0.64px\n---\n');
const r = load(tmp);
ok(r.colors.some((c) => c.name === 'colors.text' && c.hex === '#111111'), 'alias colour should become a token');
ok(r.broken.length === 1 && r.broken[0].ref === '{colors.blue}', 'broken reference should be reported');
ok(r.type[0].lineHeight === 1.25 && Math.abs(r.type[0].letterSpacing + 0.02) < 1e-9, 'px line height and letter spacing should convert to ratio and em');

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
