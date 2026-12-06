import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { normalizeReportRoot } from '../corpus/run.mjs';

describe('normalizeReportRoot', () => {
  it('uses the physical cache path when a worktree cache is linked elsewhere', () => {
    const alias = path.resolve('.cache', 'repos');
    const physical = path.resolve('shared-cache', 'repos');
    const report = { root: path.join(alias, 'example-repo', 'packages', 'app') };

    expect(normalizeReportRoot(report, alias, physical)).toBe(report);
    expect(report.root).toBe(path.join(physical, 'example-repo', 'packages', 'app'));
  });

  it('leaves roots outside the cache alias unchanged', () => {
    const report = { root: '/tmp/harness-score-example' };
    expect(normalizeReportRoot(report, '/cache/repos', '/physical/cache/repos')).toBe(report);
    expect(report.root).toBe('/tmp/harness-score-example');
  });

  it('leaves reports without a root unchanged', () => {
    const report = { score: { earned: 10 } };
    expect(normalizeReportRoot(report, '/cache/repos', '/physical/cache/repos')).toBe(report);
  });
});
