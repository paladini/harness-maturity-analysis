#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
// Re-scan Windows-hostile pinned checkouts under Linux without changing pins.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinnedClone, runHarnessScore } from './lib/scan.mjs';
import { normalizeReportRoot } from './run.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), 'manifest.json');
const REPORTS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'reports');
const RECEIPT_PATH = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  `scan-environment-${new Date().toISOString().slice(0, 10)}-linux-fallback.json`,
);

function selectedNames(argv) {
  const index = argv.indexOf('--only');
  if (index < 0 || !argv[index + 1])
    throw new Error('Usage: node corpus/run-linux-fallback.mjs --only name[,name...]');
  return new Set(argv[index + 1].split(',').filter(Boolean));
}

function sha256(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

const selected = selectedNames(process.argv.slice(2));
const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
const entries = manifest.entries.filter((entry) => selected.has(entry.name));
if (entries.length !== selected.size) {
  const found = new Set(entries.map((entry) => entry.name));
  const missing = [...selected].filter((name) => !found.has(name));
  throw new Error(`Names missing from manifest: ${missing.join(', ')}`);
}
if (entries.some((entry) => entry.scanStatus)) {
  throw new Error('Refusing to score entries already marked unavailable in the manifest');
}

mkdirSync(REPORTS_DIR, { recursive: true });
const receipts = [];
const failures = [];
for (const entry of entries) {
  const checkout = mkdtempSync(path.join(os.tmpdir(), `harness-score-${entry.name}.`));
  rmSync(checkout, { recursive: true, force: true });
  try {
    const { reused } = pinnedClone(entry.repoUrl, entry.commit, checkout, {
      checkoutExcludes: entry.checkoutExcludes,
    });
    if (reused) throw new Error('Unexpected fallback cache hit');
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: checkout, encoding: 'utf8' }).trim();
    if (head !== entry.commit) throw new Error(`Checked out ${head}; expected ${entry.commit}`);
    const scanTarget = entry.scanSubpath ? path.join(checkout, entry.scanSubpath) : checkout;
    const report = normalizeReportRoot(
      runHarnessScore(manifest.toolVersion, scanTarget),
      entry.name,
      entry.scanSubpath,
    );
    const complete =
      report.verdicts?.maturity?.status === 'complete' || (!report.verdicts && Array.isArray(report.checks));
    const reportPath = path.join(REPORTS_DIR, `${entry.name}.json`);
    writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    receipts.push({
      repository: entry.name,
      repoUrl: entry.repoUrl,
      commit: entry.commit,
      checkoutHead: head,
      checkoutDepth: 1,
      excludedPaths: entry.checkoutExcludes ?? [],
      targetCodeExecuted: false,
      report: path.relative(ROOT, reportPath).replaceAll(path.sep, '/'),
      reportSha256: sha256(reportPath),
      status: !report.truncated && complete ? 'complete' : 'incomplete',
    });
    process.stdout.write(`${entry.name}: ${report.level.name} ${report.score.earned}/${report.score.max}\n`);
  } catch (error) {
    failures.push({ repository: entry.name, commit: entry.commit, error: String(error.message ?? error) });
    process.stderr.write(`${entry.name}: FAILED: ${error.message}\n`);
  } finally {
    rmSync(checkout, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 });
  }
}

const previousReceipt = existsSync(RECEIPT_PATH) ? JSON.parse(readFileSync(RECEIPT_PATH, 'utf8')) : null;
const scansByRepository = new Map(
  [...(previousReceipt?.scans ?? []), ...receipts].map((scan) => [scan.repository, scan]),
);
const receipt = {
  runDate: manifest.runDate,
  toolVersion: manifest.toolVersion,
  environment: {
    os: readFileSync('/etc/os-release', 'utf8')
      .split('\n')
      .find((line) => line.startsWith('PRETTY_NAME='))
      ?.split('=')[1]
      ?.replaceAll('"', ''),
    kernel: execFileSync('uname', ['-r'], { encoding: 'utf8' }).trim(),
    wsl2: /microsoft-standard-wsl2/i.test(execFileSync('uname', ['-r'], { encoding: 'utf8' })),
  },
  scans: [...scansByRepository.values()],
  failures: [
    ...(previousReceipt?.failures ?? []).filter((failure) => !selected.has(failure.repository)),
    ...failures,
  ],
};
writeFileSync(RECEIPT_PATH, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8');
process.stdout.write(`Receipt: ${path.relative(ROOT, RECEIPT_PATH)}\n`);
if (failures.length > 0 || receipts.some((item) => item.status !== 'complete')) process.exitCode = 1;
