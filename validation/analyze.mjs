#!/usr/bin/env node
// node validation/analyze.mjs <ratings-dir-with-csvs> [sampleDir] [out.md]
// Unblinds ONLY after ratings are collected: needs sample/key.json and checks it against commitment.json.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze, cleanRatings, parseCsv, verdict } from './lib/analyze.mjs';
import { sha256 } from './lib/rng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const [ratingsDir, sampleDir = join(here, 'sample'), outFile] = process.argv.slice(2);
if (!ratingsDir) {
  console.error('usage: analyze.mjs <ratings-dir> [sample-dir] [report.md]');
  process.exit(2);
}
const read = (f) => readFileSync(join(sampleDir, f), 'utf8');
const commitment = JSON.parse(read('commitment.json'));
if (sha256(read('key.json')) !== commitment.keySha256)
  throw new Error('key.json does not match the pre-registered commitment');
if (sha256(read('assignments.json')) !== commitment.assignmentsSha256)
  throw new Error('assignments.json changed after commitment');
const key = JSON.parse(read('key.json'));
const assignments = JSON.parse(read('assignments.json'));
const rows = readdirSync(ratingsDir)
  .filter((f) => f.endsWith('.csv'))
  .flatMap((f) => parseCsv(readFileSync(join(ratingsDir, f), 'utf8')));
const { ok, rejected } = cleanRatings(rows, { itemIds: new Set(key.map((k) => k.id)), assignments });
const res = analyze({ ratings: ok, key, seed: commitment.seed });

const f = (x, d = 2) => (x === null || x === undefined ? 'n/a' : Number(x).toFixed(d));
const ci = (c) => (c ? `[${f(c[0])}, ${f(c[1])}]` : 'n/a');
const md = `# Human validation of harness-score levels: report

**Status:** ${verdict(res)}

Sample: seed \`${commitment.seed}\`, ${commitment.items} repositories (${commitment.perLevel} per scanner level, pinned commits, scanner ${commitment.toolVersion}). Population by level: ${JSON.stringify(commitment.populationByLevel)}.
Ratings used: ${res.ratings} from ${res.raters} raters on ${res.items} repositories (mean ${f(res.meanRatersPerItem)} raters each). Rejected rows: ${rejected.length}.

## Scanner level vs rater consensus (median of raters)

| Metric | Value | 95% bootstrap CI |
|---|---|---|
| Exact agreement | ${f(res.scannerVsConsensus.exact)} | ${ci(res.scannerVsConsensus.exactCI)} |
| Within one level | ${f(res.scannerVsConsensus.within1)} | |
| Quadratic weighted kappa | ${f(res.scannerVsConsensus.weightedKappa)} | ${ci(res.scannerVsConsensus.weightedKappaCI)} |
| Spearman, mean rater level vs score % | ${f(res.scannerVsConsensus.spearmanMeanRaterVsScorePercent)} | |

Single rater vs scanner: exact ${f(res.scannerVsSingleRater.exact)}, within one ${f(res.scannerVsSingleRater.within1)} (n=${res.scannerVsSingleRater.n}).

## Between raters

Krippendorff's alpha (ordinal): ${f(res.interRater.krippendorffAlphaOrdinal)}. Mean pairwise weighted kappa: ${f(res.interRater.meanPairwiseWeightedKappa)} over ${res.interRater.pairs} rater pairs.
Scanner-vs-rater agreement can't be read as high or low without this ceiling: raters who disagree with each other cap what any scanner can reach.

## Confusion matrix (rows: scanner level, columns: rater consensus)

| | 0 | 1 | 2 | 3 | 4 |
|---|---|---|---|---|---|
${res.confusionScannerRowsConsensusCols.map((r, i) => `| L${i} | ${r.join(' | ')} |`).join('\n')}

## Needs adjudication (raters differ by two or more levels)

${res.needsAdjudication.length ? res.needsAdjudication.join(', ') : 'none'}

## Limits

- Strata were sampled evenly by scanner level, so rare levels are over-represented against the corpus; the corpus itself is not a random sample of GitHub.
- Raters read a public repository; anyone who looked up its score beforehand is excluded only if they said so.
- Rubric wording is the scanner's own level definitions, so this measures agreement on one construct, not that the construct is right.
- Rejected rows: ${rejected.map((r) => `${r.rater}/${r.item}: ${r.reason}`).join('; ') || 'none'}.

## Raw data

| item | repo | scanner level | ratings |
|---|---|---|---|
${key
  .filter((k) => ok.some((r) => r.item === k.id))
  .map(
    (k) =>
      `| ${k.id} | ${k.name} | ${k.level} | ${ok
        .filter((r) => r.item === k.id)
        .map((r) => `${r.rater}:${r.level}`)
        .join(' ')} |`,
  )
  .join('\n')}
`;
if (outFile) writeFileSync(outFile, md);
else process.stdout.write(md);
