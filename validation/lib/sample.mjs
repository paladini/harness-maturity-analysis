import { rngFromSeed, sha256, shuffle } from './rng.mjs';

export const LEVELS = [0, 1, 2, 3, 4];

/** Entries that may be shown to raters. Pure: takes manifest entries + reports by name. */
export function eligible(entries, reportsByName) {
  const rows = [];
  for (const entry of entries) {
    const report = reportsByName.get(entry.name);
    if (!report || report.truncated) continue;
    if (entry.isStressCase || entry.category?.startsWith('control-')) continue;
    if (/github\.com\/paladini\//i.test(entry.repoUrl)) continue; // maintainer's own repos
    if (entry.scanSubpath) continue; // raters judge a whole repository
    rows.push({ entry, report });
  }
  return rows;
}

/**
 * Stratified sample: perLevel repositories from each scanner level, drawn without
 * replacement. Strata smaller than perLevel are taken whole and reported.
 */
export function stratifiedSample(rows, { seed, perLevel }) {
  const rng = rngFromSeed(`${seed}:sample`);
  const picked = [];
  const shortfall = {};
  for (const level of LEVELS) {
    const pool = rows
      .filter((r) => r.report.level.index === level)
      .sort((a, b) => a.entry.name.localeCompare(b.entry.name));
    const take = shuffle(pool, rng).slice(0, perLevel);
    if (take.length < perLevel) shortfall[level] = { wanted: perLevel, got: take.length };
    picked.push(...take);
  }
  // Opaque ids: derived from seed + name, order shuffled so position leaks nothing.
  const items = shuffle(picked, rngFromSeed(`${seed}:order`)).map((r) => ({
    id: `R-${sha256(`${seed}:${r.entry.name}`).slice(0, 8)}`,
    row: r,
  }));
  return { items, shortfall, populationByLevel: countByLevel(rows) };
}

function countByLevel(rows) {
  const c = Object.fromEntries(LEVELS.map((l) => [l, 0]));
  for (const r of rows) c[r.report.level.index]++;
  return c;
}

/**
 * Give every item to exactly `perItem` distinct raters, keeping rater loads within one
 * item of each other. Each rater's list is then shuffled independently.
 */
export function assign(itemIds, { raters, perItem, seed }) {
  if (perItem > raters) throw new Error('raters per item cannot exceed number of raters');
  const rng = rngFromSeed(`${seed}:assign`);
  const ids = Array.from({ length: raters }, (_, i) => `rater-${String(i + 1).padStart(2, '0')}`);
  const load = Object.fromEntries(ids.map((r) => [r, 0]));
  const lists = Object.fromEntries(ids.map((r) => [r, []]));
  for (const item of itemIds) {
    const order = shuffle(ids, rng).sort((a, b) => load[a] - load[b]);
    for (const r of order.slice(0, perItem)) {
      lists[r].push(item);
      load[r]++;
    }
  }
  for (const r of ids) lists[r] = shuffle(lists[r], rngFromSeed(`${seed}:order:${r}`));
  return lists;
}
