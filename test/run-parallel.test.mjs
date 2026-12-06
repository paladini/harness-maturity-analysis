import { mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createBatches, parseArgs, selectEntries } from '../corpus/run-parallel.mjs';

describe('parallel corpus runner', () => {
  it('defaults to four jobs and accepts a bounded job count', () => {
    expect(parseArgs([])).toEqual({ jobs: 4, resume: false });
    expect(parseArgs(['--jobs', '2', '--resume'])).toEqual({ jobs: 2, resume: true });
    expect(() => parseArgs(['--jobs', '0'])).toThrow(/integer from 1 to 8/);
    expect(() => parseArgs(['--jobs', 'nine'])).toThrow(/integer from 1 to 8/);
  });

  it('batches every manifest entry once and preserves manifest order', () => {
    const entries = Array.from({ length: 205 }, (_, index) => ({ name: `repo-${index}` }));
    const batches = createBatches(entries, 100);
    expect(batches.map((batch) => batch.length)).toEqual([100, 100, 5]);
    expect(batches.flat()).toEqual(entries);
  });

  it('splits long names before they exceed Windows command-line limits', () => {
    const entries = Array.from({ length: 20 }, (_, index) => ({ name: `repo-${index}-${'x'.repeat(900)}` }));
    const batches = createBatches(entries);
    expect(batches.every((batch) => batch.length === 15 || batch.length === 5)).toBe(true);
    expect(batches.flat()).toEqual(entries);
  });

  it('resumes only reports still missing the pinned version and retains unavailable status in history', () => {
    const reportsDir = mkdtempSync(path.join(os.tmpdir(), 'harness-run-resume-'));
    writeFileSync(
      path.join(reportsDir, 'done.json'),
      JSON.stringify({ tool: { name: 'harness-score', version: '1.12.3' } }),
    );
    const entries = [{ name: 'done' }, { name: 'stale' }, { name: 'gone', scanStatus: 'failed' }];
    expect(selectEntries(entries, { resume: true, reportsDir, toolVersion: 'harness-score@1.12.3' })).toEqual(
      [{ name: 'stale' }],
    );
  });
});
