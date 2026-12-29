#!/usr/bin/env node
// Builds analysis/state-of-harness/rescore-<version>.json from a rescore output directory.
// Usage: node corpus/rescore/bundle.mjs <outDir> <label> <scanner e.g. harness-score@1.22.0> <source note> <scanDate>
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const [dir, label, scanner, source, scanDate] = process.argv.slice(2);
const repos = [];
let checkMeta = null;
for (const f of readdirSync(dir)
  .filter((x) => x.endsWith('.json'))
  .sort()) {
  const d = JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
  const base = { name: d.name, category: d.category, commit: d.commit, scanSubpath: d.scanSubpath ?? null };
  const r = d.runs?.[label];
  if (d.cloneFailed)
    repos.push({
      ...base,
      status: 'unavailable',
      reason: 'pinned commit could not be fetched from the manifest origin',
    });
  else if (r.status !== 'scored')
    repos.push({
      ...base,
      status: r.status === 'scan-failed' ? 'incomplete-verdict' : r.status,
      reason: 'scanner refused a complete maturity verdict',
    });
  else {
    checkMeta ??= r.checkMeta;
    repos.push({
      ...base,
      status: 'scored',
      level: r.level,
      levelName: r.levelName,
      percent: r.percent,
      earned: r.earned,
      max: r.max,
      gaps: r.gaps,
      detected: r.detected,
      dims: r.dims,
      checks: r.checks,
    });
  }
}
const out = {
  schema: 'state-of-harness-rescore/1',
  scanner,
  source,
  scanDate,
  columns: { dims: '[earned,max,applicable,percent]', checks: '[earned,points,passed,applicable]' },
  checkMeta,
  repos,
};
const target = path.join('analysis/state-of-harness', `rescore-${scanner.split('@')[1]}.json`);
writeFileSync(target, JSON.stringify(out));
console.log(target, repos.length);
