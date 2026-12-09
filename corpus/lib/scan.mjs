// Shared clone + scan engine. corpus/run.mjs (strict, SHA-pinned, corpus-only)
// and corpus/score-adhoc.mjs (loose, any ref, any repo) both build on
// cloneAtRef() so the tricky cross-platform bits — the Windows npx .cmd
// EINVAL fix, the shallow-fetch-then-full-clone fallback — exist exactly
// once.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { reportMatchesToolVersion } from './history.mjs';

const GIT_HTTP_OPTIONS = [
  '-c',
  'http.version=HTTP/1.1',
  '-c',
  'http.lowSpeedLimit=1',
  '-c',
  'http.lowSpeedTime=30',
];

export function sh(file, args, cwd, { env = {} } = {}) {
  return execFileSync(file, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
    encoding: 'utf8',
  });
}

/**
 * Runs a command that might resolve to a Windows .cmd/.bat shim (npx does).
 * CreateProcess can't launch those directly — Windows needs cmd.exe to
 * interpret them — but `shell: true` makes Node build a raw command-line
 * string and only concatenate args into it, not escape them (see Node's
 * DEP0190). Routing through `cmd.exe /d /s /c <file> <args...>` instead
 * keeps every argument in execFileSync's normal argv array, so Node's
 * standard per-argument Windows escaping still applies — cmd.exe is a real
 * executable, not a shell string target.
 */
export function shViaShim(file, args, cwd) {
  if (process.platform === 'win32') {
    return sh('cmd.exe', ['/d', '/s', '/c', file, ...args], cwd);
  }
  return sh(file, args, cwd);
}

export function currentHead(dir) {
  try {
    return sh('git', ['rev-parse', 'HEAD'], dir).trim();
  } catch {
    return null;
  }
}

export function sparseCheckoutPatterns(excludes = []) {
  const patterns = excludes.map((excludedPath) => {
    const normalized = excludedPath.replaceAll('\\', '/').replace(/^\/+|\/+$/g, '');
    if (!normalized || normalized.split('/').includes('..')) {
      throw new Error(`invalid checkout exclusion: ${excludedPath}`);
    }
    return `!/${normalized}/**`;
  });
  return ['/*', ...patterns];
}

export function worktreeMatchesHead(dest) {
  try {
    sh('git', ['diff-index', '--quiet', 'HEAD', '--'], dest);
    return true;
  } catch {
    // Windows may check out an LF blob as CRLF when the repository declares
    // text eol=crlf. Accept that line-ending conversion while still letting
    // Git reject missing files and every other content change.
    try {
      sh('git', ['diff-index', '--quiet', '--ignore-cr-at-eol', 'HEAD', '--'], dest);
      return true;
    } catch {
      // Some repositories commit CRLF bytes directly. Accept only files whose
      // unfiltered bytes still match the pinned tree; missing files fail here.
    }
    try {
      const changed = sh('git', ['diff-index', '--name-only', '-z', 'HEAD', '--'], dest)
        .split('\0')
        .filter(Boolean);
      for (const file of changed) {
        if (!existsSync(path.join(dest, file))) return false;
        const expected = sh('git', ['rev-parse', `HEAD:${file}`], dest).trim();
        const actual = sh('git', ['hash-object', '--no-filters', '--', file], dest).trim();
        if (actual !== expected) return false;
      }
      return changed.length > 0;
    } catch {
      return false;
    }
  }
}

function checkoutMatches(ref, dest, checkoutExcludes) {
  if (currentHead(dest) !== ref) return false;

  const sparseCheckoutPath = path.join(dest, '.git', 'info', 'sparse-checkout');
  if (checkoutExcludes.length > 0) {
    if (!existsSync(sparseCheckoutPath)) return false;
    const expected = `${sparseCheckoutPatterns(checkoutExcludes).join('\n')}\n`;
    if (readFileSync(sparseCheckoutPath, 'utf8') !== expected) return false;
  } else if (existsSync(sparseCheckoutPath)) {
    return false;
  }

  const marker = path.join(dest, '.git', 'harness-corpus-compact');
  if (existsSync(marker)) {
    try {
      sh('git', ['checkout', '--force', '-q', '--detach', ref], dest, {
        env: { GIT_LFS_SKIP_SMUDGE: '1' },
      });
    } catch {
      return false;
    }
    rmSync(marker);
  }

  return worktreeMatchesHead(dest);
}

export function compactPinnedCheckout(dest) {
  const marker = path.join(dest, '.git', 'harness-corpus-compact');
  writeFileSync(marker, '');
  const emptyTree = sh('git', ['mktree'], dest).trim();
  sh('git', ['read-tree', '--reset', '-u', emptyTree], dest);
}

// Pinned fetches request one commit. Ad-hoc branches and tags may fall back
// to broader refs and are always fetched again because their tips can move.
export function cloneAtRef(repoUrl, ref, dest, { checkoutExcludes = [], pinned = false } = {}) {
  if (existsSync(dest)) {
    if (checkoutMatches(ref, dest, checkoutExcludes)) return { reused: true, headSha: ref };
    rmSync(dest, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 });
  }
  mkdirSync(dest, { recursive: true });
  sh('git', ['init', '-q', '--template='], dest);
  // Git for Windows otherwise rejects deeply nested fixture paths even when
  // NTFS can represent them. Keep the full tree rather than dropping signals.
  sh('git', ['config', 'core.longpaths', 'true'], dest);
  sh('git', ['config', 'core.autocrlf', 'false'], dest);
  sh('git', ['remote', 'add', 'origin', repoUrl], dest);
  if (checkoutExcludes.length > 0) {
    sh('git', ['config', 'core.sparseCheckout', 'true'], dest);
    sh('git', ['config', 'core.protectNTFS', 'false'], dest);
    sh('git', ['config', 'remote.origin.promisor', 'true'], dest);
    sh('git', ['config', 'remote.origin.partialclonefilter', 'blob:none'], dest);
    const sparseCheckoutPath = path.join(dest, '.git', 'info', 'sparse-checkout');
    mkdirSync(path.dirname(sparseCheckoutPath), { recursive: true });
    writeFileSync(sparseCheckoutPath, `${sparseCheckoutPatterns(checkoutExcludes).join('\n')}\n`, 'utf8');
  }
  let checkoutTarget = 'FETCH_HEAD';
  const objectFilter = checkoutExcludes.length > 0 ? ['--filter=blob:none'] : [];
  try {
    sh(
      'git',
      [...GIT_HTTP_OPTIONS, 'fetch', '--no-tags', ...objectFilter, '--depth', '1', 'origin', ref],
      dest,
    );
  } catch (error) {
    if (pinned) throw error;
    sh(
      'git',
      [
        ...GIT_HTTP_OPTIONS,
        'fetch',
        ...objectFilter,
        'origin',
        '+refs/heads/*:refs/remotes/origin/*',
        '+refs/tags/*:refs/tags/*',
      ],
      dest,
    );
    checkoutTarget = ref;
  }
  sh('git', ['checkout', '-q', checkoutTarget], dest, {
    env: { GIT_LFS_SKIP_SMUDGE: '1' },
  });
  // Git can report path creation errors yet return success from checkout.
  // A missing tracked file would silently change the scanner input.
  if (!worktreeMatchesHead(dest)) {
    throw new Error(`checkout is incomplete or modified: ${dest}`);
  }
  return { reused: false, headSha: currentHead(dest) };
}

/** Strict: throws unless the checked-out HEAD is exactly `commit`. Corpus pipeline only. */
export function pinnedClone(repoUrl, commit, dest, options) {
  const { reused, headSha } = cloneAtRef(repoUrl, commit, dest, { ...options, pinned: true });
  if (headSha !== commit) {
    throw new Error(`checked out ${headSha}, expected pinned commit ${commit}`);
  }
  return { reused };
}

/** Loose: any ref, no equality check — just confirms *something* was checked out. Ad-hoc use only. */
export function looseClone(repoUrl, ref, dest) {
  const { reused, headSha } = cloneAtRef(repoUrl, ref, dest);
  if (!headSha) {
    throw new Error(`clone of ${repoUrl}@${ref} produced no resolvable HEAD`);
  }
  return { reused, headSha };
}

/**
 * Parses `git ls-remote --symref <url> HEAD` output into a branch name and
 * SHA. Pure — no I/O — so it's unit-testable without a network call. Both
 * the symref line and the SHA line end in "\tHEAD"; the symref line is the
 * one distinguished by also starting with "ref:".
 */
export function parseLsRemoteSymref(output) {
  const lines = output.trim().split('\n');
  const symrefLine = lines.find((l) => l.startsWith('ref:'));
  const shaLine = lines.find((l) => /\tHEAD$/.test(l) && !l.startsWith('ref:'));
  const sha = shaLine ? shaLine.split('\t')[0] : null;
  const branch = symrefLine ? symrefLine.replace(/^ref:\s*refs\/heads\//, '').replace(/\tHEAD$/, '') : null;
  return { branch, sha };
}

/** Resolves a repo's default branch name and current tip SHA via `git ls-remote`. */
export function resolveDefaultRef(repoUrl) {
  const out = sh('git', [...GIT_HTTP_OPTIONS, 'ls-remote', '--symref', repoUrl, 'HEAD'], process.cwd());
  const { branch, sha } = parseLsRemoteSymref(out);
  if (!sha) {
    throw new Error(`could not resolve HEAD for ${repoUrl} (private repo, wrong URL, or no network?)`);
  }
  return { branch, sha };
}

export function runHarnessScore(toolVersion, targetDir, extraArgs = []) {
  const localPackage = new URL('../../node_modules/harness-score/package.json', import.meta.url);
  const localVersion = existsSync(localPackage)
    ? JSON.parse(readFileSync(localPackage, 'utf8')).version
    : null;
  const scanArgs = [targetDir, '--json', ...extraArgs];
  const out =
    toolVersion === `harness-score@${localVersion}`
      ? sh(
          process.execPath,
          [fileURLToPath(new URL('dist/cli.js', localPackage)), ...scanArgs],
          process.cwd(),
        )
      : shViaShim('npx', ['--yes', toolVersion, ...scanArgs], process.cwd());
  const report = JSON.parse(out);
  if (!reportMatchesToolVersion(report, toolVersion)) {
    throw new Error(
      `scanner returned ${report?.tool?.name ?? 'unknown'}@${report?.tool?.version ?? 'unknown'}, expected ${toolVersion}`,
    );
  }
  return report;
}
