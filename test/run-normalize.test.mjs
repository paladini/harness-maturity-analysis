import { describe, expect, it } from 'vitest';
import { normalizeReportRoot } from '../corpus/run.mjs';

describe('normalizeReportRoot', () => {
  it('writes the same root for a shared checkout on Windows or Linux', () => {
    const linux = { root: '/mnt/private-cache/example-repo/packages/app' };
    const windows = { root: 'D:/private-cache/example-repo/packages/app' };
    expect(normalizeReportRoot(linux, 'example-repo', 'packages/app')).toBe(linux);
    expect(normalizeReportRoot(windows, 'example-repo', 'packages/app')).toEqual(linux);
    expect(linux.root).toBe('/corpus/example-repo/packages/app');
  });

  it('uses the repository root when the manifest scans the whole checkout', () => {
    const report = { root: '/tmp/harness-score-example' };
    expect(normalizeReportRoot(report, 'example-repo', null).root).toBe('/corpus/example-repo');
  });
});
