#!/usr/bin/env node
// Pinned-clone + harness-score scan runner. Zero dependencies, same invariant
// as harness-score itself: given the same manifest, this produces the same
// reports without embedding machine-local cache paths.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHistorySnapshot, writeHistorySnapshot } from './lib/history.mjs';
import { compactPinnedCheckout, currentHead, pinnedClone, runHarnessScore, sh } from './lib/scan.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CACHE_DIR = path.resolve(process.env.HARNESS_CORPUS_CACHE_DIR || path.join(ROOT, '.cache', 'repos'));
const REPORTS_DIR = path.join(__dirname, 'reports');
const HISTORY_DIR = path.join(__dirname, 'history');
const MANIFEST_PATH = path.join(__dirname, 'manifest.json');

export function parseArgs(argv) {
  const onlyIdx = argv.indexOf('--only');
  const only = onlyIdx >= 0 && argv[onlyIdx + 1] ? new Set(argv[onlyIdx + 1].split(',')) : null;
  const skipIdx = argv.indexOf('--skip');
  const skip = skipIdx >= 0 && argv[skipIdx + 1] ? new Set(argv[skipIdx + 1].split(',')) : null;
  return { only, skip, pruneCache: argv.includes('--prune-cache') };
}

export function normalizeReportRoot(report, name, scanSubpath) {
  report.root = path.posix.join('/corpus', name, ...(scanSubpath ? [scanSubpath.replaceAll('\\', '/')] : []));
  return report;
}

function writeCheckoutReceipt(entry, reportPath, checkout) {
  const bytes = readFileSync(reportPath);
  const checkoutHead = currentHead(checkout);
  if (checkoutHead !== entry.commit) {
    throw new Error(`receipt checkout SHA ${checkoutHead} does not match pin ${entry.commit}`);
  }
  const receiptDir = path.join(__dirname, '..', '.cache', 'verified-checkouts');
  mkdirSync(receiptDir, { recursive: true });
  const receiptPath = path.join(receiptDir, `${entry.name}.json`);
  const receipt = {
    repository: entry.name,
    repoUrl: entry.repoUrl,
    commit: entry.commit,
    checkoutHead,
    checkoutDepth: Number(sh('git', ['rev-list', '--count', 'HEAD'], checkout).trim()),
    excludedPaths: entry.checkoutExcludes ?? [],
    scanSubpath: entry.scanSubpath,
    report: `corpus/reports/${entry.name}.json`,
    reportSha256: createHash('sha256').update(bytes).digest('hex'),
  };
  const temporaryReceipt = `${receiptPath}.${process.pid}.tmp`;
  writeFileSync(temporaryReceipt, `${JSON.stringify(receipt)}\n`, 'utf8');
  renameSync(temporaryReceipt, receiptPath);
}

// Guards the script body so vitest can import parseArgs (and, in principle,
// the other exports) without cloning repositories or shelling out to npx.
const isMain = path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1] ?? '');

if (isMain) {
  const { only, skip, pruneCache } = parseArgs(process.argv.slice(2));
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  const entries = manifest.entries.filter(
    (entry) => (only ? only.has(entry.name) : !entry.scanStatus) && !skip?.has(entry.name),
  );

  if (entries.length === 0) {
    process.stderr.write('No matching manifest entries — check --only against corpus/manifest.json names.\n');
    process.exit(2);
  }
  mkdirSync(CACHE_DIR, { recursive: true });
  mkdirSync(REPORTS_DIR, { recursive: true });

  const cacheRoot = realpathSync(CACHE_DIR);
  const compactCache = process.argv.includes('--compact-cache');
  const summary = [];
  for (const entry of entries) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(entry.name)) {
      throw new Error(`invalid corpus cache name: ${entry.name}`);
    }
    const dest = path.join(cacheRoot, entry.name);
    process.stdout.write(`\n▶ ${entry.name}  (${entry.category})\n`);
    try {
      const { reused } = pinnedClone(entry.repoUrl, entry.commit, dest, {
        checkoutExcludes: entry.checkoutExcludes,
      });
      process.stdout.write(`  ${reused ? 'cache hit' : 'fetched'} @ ${entry.commit.slice(0, 12)}\n`);

      const scanTarget = entry.scanSubpath ? path.join(dest, entry.scanSubpath) : dest;
      const report = normalizeReportRoot(
        runHarnessScore(manifest.toolVersion, scanTarget),
        entry.name,
        entry.scanSubpath,
      );

      if (report.truncated || (report.verdicts && report.verdicts.maturity?.status !== 'complete')) {
        throw new Error('scanner could not produce a complete maturity verdict');
      }
      const reportPath = path.join(REPORTS_DIR, `${entry.name}.json`);
      const temporaryReport = `${reportPath}.${process.pid}.tmp`;
      writeFileSync(temporaryReport, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
      renameSync(temporaryReport, reportPath);
      writeCheckoutReceipt(entry, reportPath, dest);

      const { level, score, detectedHarnesses } = report;
      process.stdout.write(
        `  L${level.index} · ${level.name} — ${score.earned}/${score.max} (${score.percent}%)` +
          `${detectedHarnesses.length ? ` — detected: ${detectedHarnesses.join(', ')}` : ''}\n`,
      );
      summary.push({
        name: entry.name,
        ok: true,
        status: 'scored',
        report,
        level: level.index,
        percent: score.percent,
      });
      if (compactCache) {
        compactPinnedCheckout(dest);
      } else if (pruneCache && !reused) {
        const resolvedDest = path.resolve(dest);
        const relative = path.relative(cacheRoot, resolvedDest);
        if (
          !relative ||
          relative === '.' ||
          relative.startsWith(`..${path.sep}`) ||
          path.isAbsolute(relative) ||
          path.dirname(resolvedDest) !== cacheRoot ||
          path.basename(resolvedDest) !== entry.name
        ) {
          throw new Error(`refusing to prune a path outside this repository cache: ${resolvedDest}`);
        }
        rmSync(resolvedDest, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 });
        process.stdout.write('  temporary checkout removed from this corpus cache\n');
      }
    } catch (error) {
      process.stdout.write(`  FAILED: ${error.message}\n`);
      summary.push({
        name: entry.name,
        ok: false,
        status: 'failed',
        error: String(error.message ?? error),
      });
    }
  }

  const failed = summary.filter((s) => !s.ok);
  process.stdout.write(`\n${summary.length - failed.length}/${summary.length} scanned successfully.\n`);
  if (!only && !skip && failed.length === 0) {
    const results = new Map(summary.map((result) => [result.name, result]));
    for (const entry of manifest.entries.filter((item) => item.scanStatus)) {
      results.set(entry.name, { status: entry.scanStatus, error: entry.scanNote });
    }
    const snapshot = createHistorySnapshot(manifest, results);
    const snapshotPath = writeHistorySnapshot(HISTORY_DIR, snapshot);
    process.stdout.write(`History verified: ${path.relative(ROOT, snapshotPath)}\n`);
  } else if (!only) {
    process.stdout.write('History not recorded because the full run had failures.\n');
  }
  if (failed.length > 0) {
    process.stdout.write(`Failed: ${failed.map((f) => f.name).join(', ')}\n`);
    process.exitCode = 1;
  }
}
