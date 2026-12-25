import { rngFromSeed } from './rng.mjs';

const K = 5; // levels 0..4

/** Quadratic-weighted Cohen's kappa between two equal-length integer arrays. */
export function weightedKappa(a, b) {
  const n = a.length;
  if (!n) return null;
  const obs = Array.from({ length: K }, () => new Array(K).fill(0));
  const ma = new Array(K).fill(0);
  const mb = new Array(K).fill(0);
  for (let i = 0; i < n; i++) {
    obs[a[i]][b[i]]++;
    ma[a[i]]++;
    mb[b[i]]++;
  }
  let num = 0;
  let den = 0;
  for (let i = 0; i < K; i++)
    for (let j = 0; j < K; j++) {
      const w = ((i - j) / (K - 1)) ** 2;
      num += w * obs[i][j];
      den += (w * ma[i] * mb[j]) / n;
    }
  return den === 0 ? null : 1 - num / den;
}

/**
 * Krippendorff's alpha, ordinal metric. units: array of arrays of ratings (0..4);
 * units with fewer than two ratings are ignored. Handles unequal rater counts.
 */
export function krippendorffOrdinal(units) {
  const o = Array.from({ length: K }, () => new Array(K).fill(0));
  for (const u of units) {
    const m = u.length;
    if (m < 2) continue;
    for (let i = 0; i < m; i++)
      for (let j = 0; j < m; j++) if (i !== j) o[u[i]][u[j]] += 1 / (m - 1);
  }
  const nc = o.map((row) => row.reduce((s, x) => s + x, 0));
  const n = nc.reduce((s, x) => s + x, 0);
  if (n <= 1) return null;
  const delta = (c, k) => {
    let s = 0;
    for (let g = Math.min(c, k); g <= Math.max(c, k); g++) s += nc[g];
    return (s - (nc[c] + nc[k]) / 2) ** 2;
  };
  let dObs = 0;
  let dExp = 0;
  for (let c = 0; c < K; c++)
    for (let k = 0; k < K; k++) {
      dObs += o[c][k] * delta(c, k);
      dExp += nc[c] * nc[k] * delta(c, k);
    }
  dExp /= n - 1;
  return dExp === 0 ? null : 1 - dObs / dExp;
}

export function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function ranks(xs) {
  const idx = xs.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const r = new Array(xs.length);
  for (let i = 0; i < idx.length; ) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}

export function spearman(x, y) {
  if (x.length < 3) return null;
  const rx = ranks(x);
  const ry = ranks(y);
  const mx = rx.reduce((s, v) => s + v, 0) / rx.length;
  const my = ry.reduce((s, v) => s + v, 0) / ry.length;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < rx.length; i++) {
    sxy += (rx[i] - mx) * (ry[i] - my);
    sxx += (rx[i] - mx) ** 2;
    syy += (ry[i] - my) ** 2;
  }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}

/** Percentile bootstrap over units. stat(indices) returns a number or null. */
export function bootstrap(n, stat, { seed, iterations = 2000 }) {
  const rng = rngFromSeed(`${seed}:bootstrap`);
  const vals = [];
  for (let it = 0; it < iterations; it++) {
    const idx = Array.from({ length: n }, () => Math.floor(rng() * n));
    const v = stat(idx);
    if (v !== null && Number.isFinite(v)) vals.push(v);
  }
  if (vals.length < iterations * 0.9) return null;
  vals.sort((a, b) => a - b);
  return [vals[Math.floor(0.025 * vals.length)], vals[Math.floor(0.975 * vals.length)]];
}
