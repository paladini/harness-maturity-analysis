// All ratings below are SYNTHETIC test inputs for the maths. They are never written to the repo
// and are not human ratings.
import { describe, expect, it } from 'vitest';
import { packetHtml } from '../validation/build-packets.mjs';
import { analyze, cleanRatings, parseCsv, verdict } from '../validation/lib/analyze.mjs';
import { assign, eligible, stratifiedSample } from '../validation/lib/sample.mjs';
import { krippendorffOrdinal, weightedKappa } from '../validation/lib/stats.mjs';
import { parseArgs } from '../validation/sample.mjs';

const mk = (name, level, extra = {}) => ({
  entry: {
    name,
    category: 'x',
    repoUrl: `https://github.com/o/${name}.git`,
    commit: 'abc',
    isStressCase: false,
    scanSubpath: null,
    ...extra,
  },
  report: { level: { index: level }, score: { percent: level * 20 }, truncated: false },
});

describe('sampler', () => {
  const rows = [];
  for (let l = 0; l < 5; l++) for (let i = 0; i < 12; i++) rows.push(mk(`r${l}-${i}`, l));
  it('is deterministic and stratified', () => {
    const a = stratifiedSample(rows, { seed: 's', perLevel: 5 });
    const b = stratifiedSample(rows, { seed: 's', perLevel: 5 });
    expect(a.items.map((i) => i.id)).toEqual(b.items.map((i) => i.id));
    expect(a.items).toHaveLength(25);
    for (let l = 0; l < 5; l++) expect(a.items.filter((i) => i.row.report.level.index === l)).toHaveLength(5);
    expect(stratifiedSample(rows, { seed: 'other', perLevel: 5 }).items.map((i) => i.id)).not.toEqual(
      a.items.map((i) => i.id),
    );
  });
  it('reports shortfall instead of faking strata', () => {
    expect(stratifiedSample(rows, { seed: 's', perLevel: 20 }).shortfall[0]).toEqual({ wanted: 20, got: 12 });
  });
  it('excludes stress cases, controls, subpaths, truncated, maintainer repos', () => {
    const entries = [
      mk('a', 1).entry,
      mk('b', 1, { isStressCase: true }).entry,
      mk('c', 1, { category: 'control-floor' }).entry,
      mk('d', 1, { scanSubpath: 'p' }).entry,
      mk('e', 1, { repoUrl: 'https://github.com/paladini/e.git' }).entry,
      mk('f', 1).entry,
    ];
    const reports = new Map(entries.map((e) => [e.name, mk(e.name, 1).report]));
    reports.get('f').truncated = true;
    expect(eligible(entries, reports).map((r) => r.entry.name)).toEqual(['a']);
  });
  it('assigns balanced raters, distinct per item', () => {
    const ids = Array.from({ length: 40 }, (_, i) => `i${i}`);
    const lists = assign(ids, { raters: 6, perItem: 3, seed: 's' });
    const sizes = Object.values(lists).map((l) => l.length);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
    for (const id of ids) expect(Object.values(lists).filter((l) => l.includes(id))).toHaveLength(3);
  });
  it('rejects bad options', () => {
    expect(() => parseArgs(['--raters', '0'])).toThrow();
    expect(() => parseArgs(['--nope', '1'])).toThrow();
  });
});

describe('stats', () => {
  it('kappa is 1 for identical and low for reversed', () => {
    expect(weightedKappa([0, 1, 2, 3, 4], [0, 1, 2, 3, 4])).toBeCloseTo(1);
    expect(weightedKappa([0, 1, 2, 3, 4], [4, 3, 2, 1, 0])).toBeLessThan(-0.9);
  });
  it('alpha is 1 when raters agree and handles unequal counts', () => {
    expect(
      krippendorffOrdinal([
        [0, 0],
        [2, 2, 2],
        [4, 4],
      ]),
    ).toBeCloseTo(1);
    expect(
      krippendorffOrdinal([
        [0, 4],
        [4, 0],
        [2, 2, 3],
      ]),
    ).toBeLessThan(0);
  });
});

describe('analysis', () => {
  const itemIds = new Set(['a', 'b', 'c']);
  const assignments = { 'rater-01': ['a', 'b', 'c'], 'rater-02': ['a'] };
  it('rejects unblind, unassigned, duplicate, invalid rows', () => {
    const rows = parseCsv(
      'item,rater,level,confidence,minutes,sawScanner,notes\na,rater-01,2,3,5,false,"x, ""y"""\nb,rater-01,3,3,5,true,\nb,rater-02,1,1,1,false,\na,rater-01,2,1,1,false,\nz,rater-01,1,1,1,false,\na,rater-02,9,1,1,false,\nc,rater-01,,1,1,false,',
    );
    expect(rows[0].notes).toBe('x, "y"');
    const { ok, rejected } = cleanRatings(rows, { itemIds, assignments });
    expect(ok).toHaveLength(1);
    expect(rejected.map((r) => r.reason)).toEqual([
      'rater had seen scanner output (not blind)',
      'item not assigned to this rater',
      'duplicate',
      'unknown item',
      'level not an integer 0-4',
      'could not rate',
    ]);
  });
  it('a tiny cohort is inconclusive', () => {
    const key = [
      { id: 'a', level: 2, scorePercent: 50 },
      { id: 'b', level: 3, scorePercent: 70 },
    ];
    const ratings = [
      ['a', 'rater-01', 2],
      ['a', 'rater-02', 2],
      ['b', 'rater-01', 3],
      ['b', 'rater-02', 4],
    ].map(([item, rater, level]) => ({ item, rater, level }));
    const res = analyze({ ratings, key });
    expect(res.scannerVsConsensus.exact).toBeGreaterThan(0);
    expect(verdict(res)).toMatch(/^INCONCLUSIVE/);
  });
});

describe('packets', () => {
  it('carry no level or score', () => {
    const html = packetHtml('rater-01', [
      { id: 'R-1', repoUrl: 'https://github.com/o/x.git', commit: 'abc' },
    ]);
    expect(html).not.toMatch(/scorePercent|"level"|"score"/);
    expect(html).toContain('R-1');
  });
});
