#!/usr/bin/env node
// Compares the published 1.12.5 reports with the 1.22.0 rescore bundle for the
// repos scored in both. Writes analysis/state-of-harness/rescore-comparison.json.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundle = JSON.parse(
  readFileSync(path.join(ROOT, 'analysis/state-of-harness/rescore-1.22.0.json'), 'utf8'),
);
const pct = (n, d) => (d ? Math.round((1000 * n) / d) / 10 : null);
const moves = {};
const checkChanges = {};
const passFlips = {};
const deltas = [];
let both = 0;
let sameLevel = 0;
let sameScore = 0;
let up = 0;
let down = 0;
let toolListChanged = 0;
const oldPass = {};
const newPass = {};
for (const repo of bundle.repos) {
  if (repo.status !== 'scored') continue;
  const old = JSON.parse(readFileSync(path.join(ROOT, 'corpus/reports', `${repo.name}.json`), 'utf8'));
  both++;
  const key = `L${old.level.index}->L${repo.level}`;
  moves[key] = (moves[key] ?? 0) + 1;
  if (old.level.index === repo.level) sameLevel++;
  else if (repo.level > old.level.index) up++;
  else down++;
  const d = repo.percent - old.score.percent;
  deltas.push(d);
  if (d === 0) sameScore++;
  if (JSON.stringify([...old.detectedHarnesses].sort()) !== JSON.stringify([...repo.detected].sort()))
    toolListChanged++;
  for (const c of old.checks) {
    const n = repo.checks[c.id];
    if (!n) continue;
    if (c.applicable) {
      oldPass[c.id] ??= [0, 0];
      oldPass[c.id][1]++;
      if (c.passed) oldPass[c.id][0]++;
    }
    if (n[3] === 1) {
      newPass[c.id] ??= [0, 0];
      newPass[c.id][1]++;
      if (n[2] === 1) newPass[c.id][0]++;
    }
    if (n[0] !== c.earned) {
      const k = `${c.id} ${n[0] > c.earned ? '+' : '-'}`;
      checkChanges[k] = (checkChanges[k] ?? 0) + 1;
    }
    if (Boolean(c.passed) !== (n[2] === 1)) {
      const k = `${c.id} ${n[2] === 1 ? 'fail->pass' : 'pass->fail'}`;
      passFlips[k] = (passFlips[k] ?? 0) + 1;
    }
  }
}
deltas.sort((a, b) => a - b);
const out = {
  from: 'harness-score@1.12.5 (2026-12-09)',
  to: bundle.scanner,
  comparedRepos: both,
  sameLevel,
  levelUp: up,
  levelDown: down,
  levelMoves: Object.fromEntries(
    Object.entries(moves).filter(([k]) => k.split('->')[0] !== k.split('->')[1]),
  ),
  sameScorePercent: sameScore,
  scoreDelta: {
    mean: Math.round((100 * deltas.reduce((s, v) => s + v, 0)) / both) / 100,
    min: deltas[0],
    max: deltas[deltas.length - 1],
    median: deltas[Math.floor(both / 2)],
    up: deltas.filter((v) => v > 0).length,
    down: deltas.filter((v) => v < 0).length,
  },
  detectedToolListChanged: toolListChanged,
  checkPointChanges: Object.fromEntries(Object.entries(checkChanges).sort((a, b) => b[1] - a[1])),
  checkPassFlips: Object.fromEntries(Object.entries(passFlips).sort((a, b) => b[1] - a[1])),
  passRate: Object.fromEntries(
    Object.keys(newPass).map((id) => [
      id,
      { from: pct(...(oldPass[id] ?? [0, 0])), to: pct(...newPass[id]) },
    ]),
  ),
};
writeFileSync(
  path.join(ROOT, 'analysis/state-of-harness/rescore-comparison.json'),
  `${JSON.stringify(out, null, 2)}\n`,
);
process.stdout.write(`${JSON.stringify(out, null, 1)}\n`);
