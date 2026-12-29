// Resumable sharded driver. Usage: drive.mjs <repo> <out> <listFile> <shard k/N> label=cli ...
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const [repo, out, list, shard, ...scanners] = process.argv.slice(2);
const [k, n] = shard.split('/').map(Number);
const names = readFileSync(list, 'utf8')
  .split('\n')
  .filter(Boolean)
  .filter((_, i) => i % n === k);
let done = 0;
for (const name of names) {
  const f = path.join(out, name + '.json');
  if (existsSync(f)) {
    done++;
    continue;
  } // resume
  const r = spawnSync(
    process.execPath,
    [new URL('one.mjs', import.meta.url).pathname, repo, out, name, ...scanners],
    { timeout: 900000, stdio: 'ignore' },
  );
  if (r.status !== 0) {
    // hard timeout/crash: record as a counted failure, never as a score
    const { writeFileSync, mkdirSync } = await import('node:fs');
    mkdirSync(out, { recursive: true });
    writeFileSync(f, JSON.stringify({ name, cloneFailed: 'worker-' + (r.signal ?? r.status), runs: {} }));
  }
  if (++done % 25 === 0) console.log(`shard ${k}: ${done}/${names.length}`);
}
console.log(`shard ${k} finished ${done}/${names.length}`);
