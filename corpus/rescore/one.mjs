// Scan one pinned corpus entry with N scanners. Usage: one.mjs <analysisRepo> <outDir> <name> label=scannerCli ...
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const [repo, out, name, ...scanners] = process.argv.slice(2);
const { pinnedClone } = await import(path.join(repo, 'corpus/lib/scan.mjs'));
const manifest = JSON.parse(readFileSync(path.join(repo, 'corpus/manifest.json'), 'utf8'));
const entry = manifest.entries.find((e) => e.name === name);
const dest = path.join(process.env.RESCORE_CACHE, name);
const res = {
  name,
  category: entry.category,
  commit: entry.commit,
  scanSubpath: entry.scanSubpath ?? null,
  runs: {},
};
const t0 = Date.now();
try {
  pinnedClone(entry.repoUrl, entry.commit, dest, { checkoutExcludes: entry.checkoutExcludes });
  res.cloneMs = Date.now() - t0;
  const target = entry.scanSubpath ? path.join(dest, entry.scanSubpath) : dest;
  for (const s of scanners) {
    const [label, cli] = s.split('=');
    const t1 = Date.now();
    try {
      const o = execFileSync(process.execPath, [cli, target, '--json'], {
        maxBuffer: 1 << 30,
        encoding: 'utf8',
        timeout: 300000,
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      const r = JSON.parse(o);
      const complete = !r.truncated && r.verdicts?.maturity?.status === 'complete';
      res.runs[label] = {
        status: complete ? 'scored' : 'incomplete',
        reason: complete ? undefined : r.truncated ? 'truncated' : 'verdict-' + r.verdicts?.maturity?.status,
        version: r.tool.version,
        ms: Date.now() - t1,
        level: r.level.index,
        gaps: r.level.nextLevelGaps,
        levelName: r.level.name,
        capped: r.level.capped,
        percent: r.score.percent,
        earned: r.score.earned,
        max: r.score.max,
        detected: r.detectedHarnesses,
        dims: Object.fromEntries(r.dimensions.map((d) => [d.id, [d.earned, d.max, d.applicable, d.percent]])),
        checks: Object.fromEntries(
          r.checks.map((c) => [c.id, [c.earned, c.points, c.passed ? 1 : 0, c.applicable ? 1 : 0]]),
        ),
        checkMeta: Object.fromEntries(r.checks.map((c) => [c.id, [c.title, c.dimension]])),
      };
    } catch (e) {
      res.runs[label] = {
        status: 'scan-failed',
        reason: String(e.message).slice(0, 200),
        ms: Date.now() - t1,
      };
    }
  }
} catch (e) {
  res.cloneFailed = String(e.message).slice(0, 300);
}
rmSync(dest, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const f = path.join(out, name + '.json');
writeFileSync(f + '.tmp', JSON.stringify(res));
renameSync(f + '.tmp', f);
