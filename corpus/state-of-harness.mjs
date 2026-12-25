#!/usr/bin/env node
// Deterministic: derives every number in analysis/state-of-harness-2026.md from
// corpus/reports/*.json + corpus/manifest.json + results/leaderboard.csv.
// Usage: node corpus/state-of-harness.mjs  -> writes analysis/state-of-harness/data.json (SOH_SOURCE=reports -> data-1.12.5.json)
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const manifest = JSON.parse(readFileSync(path.join(__dirname, 'manifest.json'), 'utf8'));
const csv = readFileSync(path.join(ROOT, 'results/leaderboard.csv'), 'utf8').trim().split('\n');

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (ch === ',' && !q) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}
const header = parseCsvLine(csv[0]);
const meta = new Map();
for (const line of csv.slice(1)) {
  const v = parseCsvLine(line);
  const r = Object.fromEntries(header.map((h, i) => [h, v[i]]));
  meta.set(r.name, r);
}

const COHORT_LABEL = {
  'github-top-software-popularity': 'GitHub top software (by stars)',
  'developer-infrastructure-popularity-816': 'Developer infrastructure (by stars)',
  'geospatial-mapping-popularity-1000': 'Geospatial & mapping (by stars)',
  'game-ai-popularity': 'Video-game AI (by stars)',
  'agent-ecosystem-popularity': 'Agent ecosystem (by stars)',
  'ai-ide-adoption': 'Has an AI instruction file (selected on it)',
  '': 'Curated early phases (AI labs, exemplars, showcases)',
};
const OTHER = 'Small topical cohorts (AI, media, crypto)';
const cohortOf = (c) => COHORT_LABEL[c] ?? OTHER;

// Source of the per-repo results. Default: the published rescore bundle
// (analysis/state-of-harness/rescore-*.json, harness-score from npm). Set
// SOH_SOURCE=reports to rebuild the original 1.12.5 numbers from corpus/reports.
const RESCORE_PATH = path.join(
  ROOT,
  process.env.SOH_RESCORE ?? 'analysis/state-of-harness/rescore-1.22.0.json',
);
const SOURCE = process.env.SOH_SOURCE ?? 'rescore';
const OUT_PATH = path.join(
  ROOT,
  SOURCE === 'reports' ? 'analysis/state-of-harness/data-1.12.5.json' : 'analysis/state-of-harness/data.json',
);

function reportFromBundle(bundle, repo) {
  return {
    tool: { name: 'harness-score', version: bundle.scanner.split('@')[1] },
    level: { index: repo.level, nextLevelGaps: repo.gaps },
    score: { percent: repo.percent },
    detectedHarnesses: repo.detected,
    dimensions: Object.entries(repo.dims).map(([id, d]) => ({ id, percent: d[3] })),
    checks: Object.entries(repo.checks).map(([id, c]) => ({
      id,
      title: bundle.checkMeta[id][0],
      dimension: bundle.checkMeta[id][1],
      points: c[1],
      earned: c[0],
      passed: c[2] === 1,
      applicable: c[3] === 1,
    })),
  };
}

const bundle = SOURCE === 'reports' ? null : JSON.parse(readFileSync(RESCORE_PATH, 'utf8'));
const bundleRepos = bundle ? new Map(bundle.repos.map((r) => [r.name, r])) : null;
const recs = [];
const notScored = {};
for (const [name, m] of meta) {
  let report;
  if (bundle) {
    const repo = bundleRepos.get(name);
    if (!repo) throw new Error(`${name}: missing from rescore bundle`);
    if (repo.status !== 'scored') {
      notScored[repo.status] = (notScored[repo.status] ?? 0) + 1;
      continue;
    }
    report = reportFromBundle(bundle, repo);
  } else {
    report = JSON.parse(readFileSync(path.join(__dirname, 'reports', `${name}.json`), 'utf8'));
    if (report.tool.version !== '1.12.5') throw new Error(`${name}: ${report.tool.version}`);
  }
  recs.push({
    name,
    m,
    report,
    cohort: cohortOf(m.selectionCohort),
    stars: m.githubStars ? Number(m.githubStars) : null,
  });
}

const pct = (n, d) => (d ? Math.round((1000 * n) / d) / 10 : null);
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length
    ? s.length % 2
      ? s[(s.length - 1) / 2]
      : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
    : null;
};
function rank(a) {
  const idx = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]);
  const r = new Array(a.length);
  for (let i = 0; i < idx.length; ) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}
function spearman(x, y) {
  const a = rank(x);
  const b = rank(y);
  const n = a.length;
  const ma = a.reduce((s, v) => s + v, 0) / n;
  const mb = b.reduce((s, v) => s + v, 0) / n;
  let sab = 0;
  let saa = 0;
  let sbb = 0;
  for (let i = 0; i < n; i++) {
    sab += (a[i] - ma) * (b[i] - mb);
    saa += (a[i] - ma) ** 2;
    sbb += (b[i] - mb) ** 2;
  }
  return Math.round((1000 * sab) / Math.sqrt(saa * sbb)) / 1000;
}

const LEVELS = ['L0', 'L1', 'L2', 'L3', 'L4'];
function levelDist(rs) {
  const c = [0, 0, 0, 0, 0];
  for (const r of rs) c[r.report.level.index]++;
  return { n: rs.length, counts: c, pct: c.map((v) => pct(v, rs.length)) };
}
function checkRate(rs, id) {
  let app = 0;
  let pass = 0;
  for (const r of rs) {
    const c = r.report.checks.find((k) => k.id === id);
    if (c?.applicable) {
      app++;
      if (c.passed) pass++;
    }
  }
  return { applicable: app, passed: pass, pct: pct(pass, app) };
}

const out = {
  scanner: bundle ? bundle.scanner : manifest.toolVersion,
  runDate: bundle ? bundle.scanDate : manifest.runDate,
  notScored: bundle ? notScored : undefined,
  manifestEntries: manifest.entries.length,
  scored: recs.length,
  unscored: manifest.entries.length - recs.length,
};

out.levelOverall = levelDist(recs);
const cohorts = [...new Set(recs.map((r) => r.cohort))];
out.byCohort = {};
for (const c of cohorts) {
  const rs = recs.filter((r) => r.cohort === c);
  out.byCohort[c] = {
    ...levelDist(rs),
    medianPercent: median(rs.map((r) => r.report.score.percent)),
    hasContextFile: pct(
      rs.filter((r) => r.report.checks.find((k) => k.id === 'CTX-01')?.passed).length,
      rs.length,
    ),
    hasHooks: pct(rs.filter((r) => r.report.checks.find((k) => k.id === 'HKS-01')?.passed).length, rs.length),
    hasSkills: pct(
      rs.filter((r) => r.report.checks.find((k) => k.id === 'SKL-01')?.passed).length,
      rs.length,
    ),
    hasGateHook: pct(
      rs.filter((r) => r.report.checks.find((k) => k.id === 'HKS-03')?.passed).length,
      rs.length,
    ),
    ciRunsTests: checkRate(rs, 'CI-02').pct,
    anyHarness: pct(rs.filter((r) => r.report.detectedHarnesses.length > 0).length, rs.length),
  };
}

// Per-check pass rates, overall and for the popularity-ranked, not-AI-selected cohort.
const CHECK_IDS = recs[0].report.checks.map((c) => c.id);
const title = Object.fromEntries(recs[0].report.checks.map((c) => [c.id, c.title]));
const points = Object.fromEntries(recs[0].report.checks.map((c) => [c.id, c.points]));
const dim = Object.fromEntries(recs[0].report.checks.map((c) => [c.id, c.dimension]));
const topSw = recs.filter((r) => r.m.selectionCohort === 'github-top-software-popularity');
const ai = recs.filter((r) => r.m.selectionCohort === 'ai-ide-adoption');
out.checks = CHECK_IDS.map((id) => ({
  id,
  title: title[id],
  dimension: dim[id],
  points: points[id],
  all: checkRate(recs, id),
  topSoftware: checkRate(topSw, id),
  aiInstructionCohort: checkRate(ai, id),
}));

// What separates levels: pass rate per check for L0-L1 vs L3-L4, ranked by gap.
const low = recs.filter((r) => r.report.level.index <= 1);
const high = recs.filter((r) => r.report.level.index >= 3);
out.separators = CHECK_IDS.map((id) => {
  const a = checkRate(low, id);
  const b = checkRate(high, id);
  return {
    id,
    title: title[id],
    lowPct: a.pct,
    highPct: b.pct,
    gap: Math.round(10 * ((b.pct ?? 0) - (a.pct ?? 0))) / 10,
  };
}).sort((x, y) => y.gap - x.gap);
out.separatorsN = { low: low.length, high: high.length };

// Median dimension percent by level.
out.dimsByLevel = {};
for (let l = 0; l <= 4; l++) {
  const rs = recs.filter((r) => r.report.level.index === l);
  out.dimsByLevel[LEVELS[l]] = {
    n: rs.length,
    ...Object.fromEntries(
      ['context', 'skills', 'hooks', 'sensors', 'ci', 'hygiene'].map((d) => [
        d,
        median(rs.map((r) => r.report.dimensions.find((x) => x.id === d)?.percent ?? 0)),
      ]),
    ),
  };
}

// Most often missing fixes: for repos below L3, share failing each applicable check, and total points left.
const below3 = recs.filter((r) => r.report.level.index < 3);
out.missing = CHECK_IDS.map((id) => {
  let app = 0;
  let fail = 0;
  for (const r of below3) {
    const c = r.report.checks.find((k) => k.id === id);
    if (c?.applicable) {
      app++;
      if (!c.passed) fail++;
    }
  }
  return {
    id,
    title: title[id],
    points: points[id],
    failPct: pct(fail, app),
    failing: fail,
    applicable: app,
  };
}).sort((x, y) => y.failPct - x.failPct);
out.missingN = below3.length;

// "Quick wins": among repos at L0, how many are within reach of L1 and what is the gap.
const nextGap = new Map();
for (const r of recs.filter((x) => x.report.level.index === 0)) {
  for (const g of r.report.level.nextLevelGaps) nextGap.set(g, (nextGap.get(g) ?? 0) + 1);
}
out.l0Gaps = [...nextGap].sort((a, b) => b[1] - a[1]).slice(0, 8);
const nextGapL1 = new Map();
for (const r of recs.filter((x) => x.report.level.index === 1)) {
  for (const g of r.report.level.nextLevelGaps) nextGapL1.set(g, (nextGapL1.get(g) ?? 0) + 1);
}
out.l1Gaps = [...nextGapL1].sort((a, b) => b[1] - a[1]).slice(0, 8);

// Stars vs score within each popularity-ranked cohort and pooled.
const withStars = recs.filter((r) => r.stars !== null && r.m.selectionCohort !== 'ai-ide-adoption');
out.starsSpearman = {
  pooledN: withStars.length,
  pooled: spearman(
    withStars.map((r) => r.stars),
    withStars.map((r) => r.report.score.percent),
  ),
  byCohort: Object.fromEntries(
    [...new Set(withStars.map((r) => r.cohort))].map((c) => {
      const rs = withStars.filter((r) => r.cohort === c);
      return [
        c,
        {
          n: rs.length,
          rho: spearman(
            rs.map((r) => r.stars),
            rs.map((r) => r.report.score.percent),
          ),
        },
      ];
    }),
  ),
};
// Level by star tier (non-AI-selected cohorts).
const tiers = [
  ['< 1k', 0, 1000],
  ['1k–5k', 1000, 5000],
  ['5k–20k', 5000, 20000],
  ['20k+', 20000, Infinity],
];
out.starTiers = tiers.map(([label, lo, hi]) => {
  const rs = withStars.filter((r) => r.stars >= lo && r.stars < hi);
  return {
    label,
    n: rs.length,
    L0: pct(rs.filter((r) => r.report.level.index === 0).length, rs.length),
    L2plus: pct(rs.filter((r) => r.report.level.index >= 2).length, rs.length),
    hasContextFile: pct(
      rs.filter((r) => r.report.checks.find((k) => k.id === 'CTX-01')?.passed).length,
      rs.length,
    ),
    medianPercent: median(rs.map((r) => r.report.score.percent)),
  };
});

// Detected harness tools.
const tool = new Map();
for (const r of recs) for (const h of r.report.detectedHarnesses) tool.set(h, (tool.get(h) ?? 0) + 1);
out.harnesses = [...tool].sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ id, n, pct: pct(n, recs.length) }));
out.noHarness = recs.filter((r) => r.report.detectedHarnesses.length === 0).length;

// Hooks conditional on having a harness file at all.
const hooksYes = recs.filter((r) => r.report.checks.find((k) => k.id === 'HKS-01')?.passed);
out.hooks = {
  withHooks: hooksYes.length,
  pctAll: pct(hooksYes.length, recs.length),
  ofThoseWithContextFile: pct(
    hooksYes.filter((r) => r.report.checks.find((k) => k.id === 'CTX-01')?.passed).length,
    recs.filter((r) => r.report.checks.find((k) => k.id === 'CTX-01')?.passed).length,
  ),
  gateHookAmongHooks: pct(
    hooksYes.filter((r) => r.report.checks.find((k) => k.id === 'HKS-03')?.passed).length,
    hooksYes.length,
  ),
  hookScriptsResolveAmongHooks: pct(
    hooksYes.filter((r) => r.report.checks.find((k) => k.id === 'HKS-05')?.passed).length,
    hooksYes.length,
  ),
};

// Skewness: how many repos have a context file but nothing else.
const ctxOnly = recs.filter((r) => {
  const p = (id) => r.report.checks.find((k) => k.id === id)?.passed;
  return p('CTX-01') && !p('SKL-01') && !p('HKS-01');
});
out.contextOnly = {
  n: ctxOnly.length,
  pctOfContextFile: pct(
    ctxOnly.length,
    recs.filter((r) => r.report.checks.find((k) => k.id === 'CTX-01')?.passed).length,
  ),
};

// Score summary.
out.percentiles = Object.fromEntries(
  [10, 25, 50, 75, 90, 99].map((p) => {
    const s = recs.map((r) => r.report.score.percent).sort((a, b) => a - b);
    return [`p${p}`, s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]];
  }),
);

writeFileSync(OUT_PATH, `${JSON.stringify(out, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(out, null, 1)}\n`);
