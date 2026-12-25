import { bootstrap, krippendorffOrdinal, median, spearman, weightedKappa } from './stats.mjs';

export const MIN_RATERS = 3;
export const MIN_ITEMS = 60;

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    if (row.some((x) => x !== '')) rows.push(row);
  }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? ''])));
}

/** Validate raw rating rows against the sample. Returns usable ratings and every rejection. */
export function cleanRatings(rows, { itemIds, assignments }) {
  const ok = [];
  const rejected = [];
  const seen = new Set();
  for (const r of rows) {
    const why = (() => {
      if (!itemIds.has(r.item)) return 'unknown item';
      if (!assignments[r.rater]) return 'unknown rater';
      if (!assignments[r.rater].includes(r.item)) return 'item not assigned to this rater';
      if (seen.has(`${r.rater}|${r.item}`)) return 'duplicate';
      if (String(r.sawScanner).toLowerCase() === 'true') return 'rater had seen scanner output (not blind)';
      if (r.level === '') return 'could not rate';
      if (!/^[0-4]$/.test(r.level)) return 'level not an integer 0-4';
      return null;
    })();
    seen.add(`${r.rater}|${r.item}`);
    if (why) rejected.push({ item: r.item, rater: r.rater, reason: why });
    else
      ok.push({
        item: r.item,
        rater: r.rater,
        level: Number(r.level),
        confidence: r.confidence,
        minutes: Number(r.minutes) || null,
      });
  }
  return { ok, rejected };
}

export function analyze({ ratings, key, seed = 'analysis' }) {
  const byItem = new Map();
  for (const r of ratings) {
    if (!byItem.has(r.item)) byItem.set(r.item, []);
    byItem.get(r.item).push(r);
  }
  const keyById = new Map(key.map((k) => [k.id, k]));
  const units = [...byItem.entries()]
    .filter(([, rs]) => rs.length >= 2)
    .map(([id, rs]) => ({
      id,
      levels: rs.map((r) => r.level),
      scanner: keyById.get(id).level,
      scorePercent: keyById.get(id).scorePercent,
    }));
  const raters = new Set(ratings.map((r) => r.rater));
  const consensus = units.map((u) => Math.round(median(u.levels)));
  const scanner = units.map((u) => u.scanner);

  // Rater-vs-scanner on single ratings, so every rater counts once per item.
  const pairs = units.flatMap((u) => u.levels.map((l) => [l, u.scanner, u.id]));
  const exact = (p) => p.filter(([l, s]) => l === s).length / p.length;
  const within1 = (p) => p.filter(([l, s]) => Math.abs(l - s) <= 1).length / p.length;

  // Rater-vs-rater: mean over all rater pairs on commonly rated items.
  const pairKappas = [];
  const rl = [...raters].sort();
  for (let a = 0; a < rl.length; a++)
    for (let b = a + 1; b < rl.length; b++) {
      const xs = [];
      const ys = [];
      for (const [, rs] of byItem) {
        const ra = rs.find((r) => r.rater === rl[a]);
        const rb = rs.find((r) => r.rater === rl[b]);
        if (ra && rb) {
          xs.push(ra.level);
          ys.push(rb.level);
        }
      }
      if (xs.length >= 10) pairKappas.push(weightedKappa(xs, ys));
    }
  const valid = pairKappas.filter((x) => x !== null);

  const confusion = Array.from({ length: 5 }, () => new Array(5).fill(0)); // [scanner][consensus]
  for (const [i, u] of units.entries()) confusion[u.scanner][consensus[i]]++;

  const kappaConsensus = (idx) =>
    weightedKappa(
      idx.map((i) => consensus[i]),
      idx.map((i) => scanner[i]),
    );
  const exactConsensus = (idx) => idx.filter((i) => consensus[i] === scanner[i]).length / idx.length;

  const meanRaterLevel = units.map((u) => u.levels.reduce((s, x) => s + x, 0) / u.levels.length);
  return {
    items: units.length,
    raters: raters.size,
    ratings: ratings.length,
    scannerVsConsensus: {
      exact: exactConsensus([...units.keys()]),
      exactCI: bootstrap(units.length, exactConsensus, { seed }),
      within1: units.filter((_, i) => Math.abs(consensus[i] - scanner[i]) <= 1).length / units.length,
      weightedKappa: kappaConsensus([...units.keys()]),
      weightedKappaCI: bootstrap(units.length, kappaConsensus, { seed }),
      spearmanMeanRaterVsScorePercent: spearman(
        meanRaterLevel,
        units.map((u) => u.scorePercent),
      ),
    },
    scannerVsSingleRater: { exact: exact(pairs), within1: within1(pairs), n: pairs.length },
    interRater: {
      krippendorffAlphaOrdinal: krippendorffOrdinal(units.map((u) => u.levels)),
      meanPairwiseWeightedKappa: valid.length ? valid.reduce((s, x) => s + x, 0) / valid.length : null,
      pairs: valid.length,
    },
    confusionScannerRowsConsensusCols: confusion,
    needsAdjudication: units
      .filter((u) => Math.max(...u.levels) - Math.min(...u.levels) >= 2)
      .map((u) => u.id),
    meanRatersPerItem: units.reduce((s, u) => s + u.levels.length, 0) / units.length,
  };
}

export function verdict(res) {
  if (res.raters < MIN_RATERS || res.items < MIN_ITEMS)
    return `INCONCLUSIVE: needs at least ${MIN_RATERS} raters and ${MIN_ITEMS} items rated by two or more raters; got ${res.raters} raters and ${res.items} items. Do not cite these numbers as validation.`;
  return 'Complete cohort. Numbers below are the study result; read the limits before quoting them.';
}
