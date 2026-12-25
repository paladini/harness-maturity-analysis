#!/usr/bin/env node
// Draws the blind validation sample from corpus/reports and writes:
//   sample/items.json       what raters may see: opaque id, repo URL, pinned commit. NO level/score.
//   sample/assignments.json which rater rates which items.
//   sample/commitment.json  hashes + parameters, committed BEFORE rating starts (pre-registration).
//   sample/key.json         id -> scanner level/score. WITHHELD from raters (gitignored).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256 } from './lib/rng.mjs';
import { assign, eligible, stratifiedSample } from './lib/sample.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

export function parseArgs(argv) {
  const o = {
    seed: 'harness-human-validation-v1',
    perLevel: 20,
    raters: 6,
    perItem: 3,
    out: join(here, 'sample'),
  };
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i].replace(/^--/, '');
    const v = argv[i + 1];
    if (v === undefined) throw new Error(`missing value for ${argv[i]}`);
    if (k === 'seed') o.seed = v;
    else if (k === 'out') o.out = v;
    else if (['perLevel', 'raters', 'perItem'].includes(k)) {
      o[k] = Number(v);
      if (!Number.isInteger(o[k]) || o[k] < 1) throw new Error(`${argv[i]} must be a positive integer`);
    } else throw new Error(`unknown option ${argv[i]}`);
  }
  return o;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const manifest = JSON.parse(readFileSync(join(root, 'corpus/manifest.json'), 'utf8'));
  const reportsDir = join(root, 'corpus/reports');
  const reports = new Map();
  for (const f of readdirSync(reportsDir).filter((x) => x.endsWith('.json')))
    reports.set(f.slice(0, -5), JSON.parse(readFileSync(join(reportsDir, f), 'utf8')));

  const rows = eligible(manifest.entries, reports);
  const { items, shortfall, populationByLevel } = stratifiedSample(rows, opts);
  const assignments = assign(
    items.map((i) => i.id),
    opts,
  );

  const publicItems = items.map((i) => ({
    id: i.id,
    repoUrl: i.row.entry.repoUrl,
    commit: i.row.entry.commit,
  }));
  const key = items.map((i) => ({
    id: i.id,
    name: i.row.entry.name,
    category: i.row.entry.category,
    level: i.row.report.level.index,
    scorePercent: i.row.report.score.percent,
    tool: `${i.row.report.tool.name}@${i.row.report.tool.version}`,
  }));
  const itemsJson = `${JSON.stringify(publicItems, null, 2)}\n`;
  const keyJson = `${JSON.stringify(key, null, 2)}\n`;
  const assignJson = `${JSON.stringify(assignments, null, 2)}\n`;
  const commitment = {
    note: 'Pre-registration. Written before any rating exists. The key itself is withheld; analyze.mjs checks it against keySha256.',
    seed: opts.seed,
    perLevel: opts.perLevel,
    raters: opts.raters,
    perItem: opts.perItem,
    manifestRunId: manifest.runId,
    toolVersion: manifest.toolVersion,
    populationByLevel,
    shortfall,
    items: items.length,
    itemsSha256: sha256(itemsJson),
    assignmentsSha256: sha256(assignJson),
    keySha256: sha256(keyJson),
  };

  mkdirSync(opts.out, { recursive: true });
  writeFileSync(join(opts.out, 'items.json'), itemsJson);
  writeFileSync(join(opts.out, 'assignments.json'), assignJson);
  writeFileSync(join(opts.out, 'key.json'), keyJson);
  writeFileSync(join(opts.out, 'commitment.json'), `${JSON.stringify(commitment, null, 2)}\n`);
  console.log(`${items.length} items, ${opts.raters} raters x ${opts.perItem} per item`);
  console.log(
    'population by level',
    populationByLevel,
    Object.keys(shortfall).length ? `shortfall ${JSON.stringify(shortfall)}` : '',
  );
  console.log(`wrote ${opts.out} (key.json must stay private)`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
