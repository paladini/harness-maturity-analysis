#!/usr/bin/env node
// Runs bounded batches of the pinned corpus concurrently while preserving the
// single-entry runner's exact-commit checks and report format.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { finished } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { reportMatchesToolVersion } from './lib/history.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MANIFEST_PATH = path.join(__dirname, 'manifest.json');
const REPORTS_DIR = path.join(__dirname, 'reports');
const RECEIPTS_DIR = path.join(ROOT, '.cache', 'verified-checkouts');
const LOGS_DIR = path.join(ROOT, '.cache', 'logs');
const RUNNER_PATH = path.join(__dirname, 'run.mjs');
const HISTORY_PATH = path.join(__dirname, 'record-history.mjs');
const BATCH_SIZE = 100;
const MAX_BATCH_ARGUMENT_LENGTH = 14_000;

export function parseArgs(argv) {
  const index = argv.indexOf('--jobs');
  const jobs = index < 0 ? 4 : Number(argv[index + 1]);
  if (!Number.isInteger(jobs) || jobs < 1 || jobs > 32) {
    throw new Error('--jobs must be an integer from 1 to 32');
  }
  const cacheMode = argv.includes('--compact-cache')
    ? '--compact-cache'
    : argv.includes('--keep-cache')
      ? '--keep-cache'
      : '--prune-cache';
  return { jobs, resume: argv.includes('--resume'), cacheMode };
}

export function hasVerifiedReceipt(entry, reportPath, receiptsDir) {
  const receiptPath = path.join(receiptsDir, `${entry.name}.json`);
  if (!existsSync(receiptPath) || !existsSync(reportPath)) return false;
  try {
    const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
    const reportSha256 = createHash('sha256').update(readFileSync(reportPath)).digest('hex');
    return (
      receipt.repository === entry.name &&
      receipt.repoUrl === entry.repoUrl &&
      receipt.commit === entry.commit &&
      receipt.checkoutHead === entry.commit &&
      receipt.reportSha256 === reportSha256
    );
  } catch {
    return false;
  }
}

export function selectEntries(entries, { resume = false, reportsDir, receiptsDir, toolVersion }) {
  return entries.filter((entry) => {
    if (!resume) return !entry.scanStatus;
    const reportPath = path.join(reportsDir, `${entry.name}.json`);
    if (!existsSync(reportPath)) return !entry.scanStatus;
    const report = JSON.parse(readFileSync(reportPath, 'utf8'));
    return (
      !reportMatchesToolVersion(report, toolVersion) || !hasVerifiedReceipt(entry, reportPath, receiptsDir)
    );
  });
}

export function createBatches(entries, batchSize = BATCH_SIZE) {
  if (!Number.isInteger(batchSize) || batchSize < 1) throw new Error('batchSize must be a positive integer');
  const batches = [];
  let batch = [];
  let argumentLength = 0;
  for (const entry of entries) {
    const extraLength = entry.name.length + (batch.length > 0 ? 1 : 0);
    if (
      batch.length > 0 &&
      (batch.length >= batchSize || argumentLength + extraLength > MAX_BATCH_ARGUMENT_LENGTH)
    ) {
      batches.push(batch);
      batch = [];
      argumentLength = 0;
    }
    batch.push(entry);
    argumentLength += entry.name.length + (batch.length > 1 ? 1 : 0);
  }
  if (batch.length > 0) batches.push(batch);
  return batches;
}

async function runBatch(entries, index, total, cacheMode) {
  const logPath = path.join(LOGS_DIR, `corpus-run-batch-${String(index + 1).padStart(3, '0')}.log`);
  const logStream = createWriteStream(logPath, 'utf8');
  const child = spawn(
    process.execPath,
    [
      RUNNER_PATH,
      '--only',
      entries.map((entry) => entry.name).join(','),
      ...(cacheMode === '--keep-cache' ? [] : [cacheMode]),
    ],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  child.stdout.pipe(logStream, { end: false });
  child.stderr.pipe(logStream, { end: false });

  const result = await new Promise((resolve) => {
    child.once('error', (error) => resolve({ code: 1, error: error.message }));
    child.once('close', (code, signal) => resolve({ code: code ?? 1, signal }));
  });
  child.stdout.unpipe(logStream);
  child.stderr.unpipe(logStream);
  logStream.end();
  await finished(logStream);

  const log = readFileSync(logPath, 'utf8');
  const match = log.match(/(\d+)\/(\d+) scanned successfully\./);
  const scanned = match?.[1] ?? '0';
  const expected = match?.[2] ?? String(entries.length);
  process.stdout.write(
    `Batch ${index + 1}/${total}: ${scanned}/${expected} scanned (exit ${result.code}).\n`,
  );
  if (result.code !== 0) {
    const tail = log.split(/\r?\n/).slice(-8).join('\n');
    process.stderr.write(`${tail}\n`);
  }
  return { index, code: result.code, error: result.error };
}

async function runScript(scriptPath) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [scriptPath], { cwd: ROOT, stdio: 'inherit' });
    child.once('error', (error) => resolve({ code: 1, error: error.message }));
    child.once('close', (code) => resolve({ code: code ?? 1 }));
  });
}

const isMain = path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1] ?? '');
if (isMain) {
  try {
    const { jobs, resume, cacheMode } = parseArgs(process.argv.slice(2));
    const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
    const unavailable = manifest.entries.filter((entry) => entry.scanStatus);
    const entries = selectEntries(manifest.entries, {
      resume,
      reportsDir: REPORTS_DIR,
      receiptsDir: RECEIPTS_DIR,
      toolVersion: manifest.toolVersion,
    });
    const batches = createBatches(entries);
    mkdirSync(LOGS_DIR, { recursive: true });
    process.stdout.write(
      `Scanning ${entries.length} repositories in batches of ${BATCH_SIZE} (${jobs} jobs); ` +
        `${unavailable.length} manifest-marked unavailable entries will remain in history.\n`,
    );

    let next = 0;
    const results = [];
    await Promise.all(
      Array.from({ length: Math.min(jobs, batches.length) }, async () => {
        while (next < batches.length) {
          const index = next++;
          results.push(await runBatch(batches[index], index, batches.length, cacheMode));
        }
      }),
    );

    const failed = results.filter((result) => result.code !== 0);
    if (failed.length > 0) {
      process.stderr.write(
        `Failed batches: ${failed.map((result) => result.index + 1).join(', ')}. No history snapshot recorded.\n`,
      );
      process.exitCode = 1;
    } else {
      const missing = [];
      for (const entry of manifest.entries) {
        if (entry.scanStatus) continue;
        const reportPath = path.join(REPORTS_DIR, `${entry.name}.json`);
        if (!existsSync(reportPath)) {
          missing.push(entry.name);
          continue;
        }
        const report = JSON.parse(readFileSync(reportPath, 'utf8'));
        if (!reportMatchesToolVersion(report, manifest.toolVersion)) missing.push(entry.name);
      }
      if (missing.length > 0) {
        process.stderr.write(
          `Reports missing or on the wrong scanner version: ${missing.join(', ')}. No history snapshot recorded.\n`,
        );
        process.exitCode = 1;
      } else {
        const history = await runScript(HISTORY_PATH);
        if (history.code !== 0) {
          process.stderr.write(`History generation failed${history.error ? `: ${history.error}` : ''}.\n`);
          process.exitCode = 1;
        } else {
          process.stdout.write(
            `${manifest.entries.length - unavailable.length}/${manifest.entries.length} reports verified for ${manifest.toolVersion}.\n`,
          );
        }
      }
    }
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 2;
  }
}
