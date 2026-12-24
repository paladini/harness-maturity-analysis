# State of Harness 2026

**What 5,979 open-source repositories look like to an AI coding agent.**

- Snapshot: corpus scored on **2026-12-09** with **`harness-score@1.12.5`**.
- Sample: **5,979 repositories** with a complete score (6,002 pinned; 23 unavailable). Every one is pinned to an exact commit in [`corpus/manifest.json`](../corpus/manifest.json).
- Reproduce every number: `npm run analysis:state-of-harness` (reads only `corpus/reports/*.json`, `corpus/manifest.json` and `results/leaderboard.csv`; output in [`state-of-harness/data.json`](state-of-harness/data.json)).
- harness-score is deterministic, filesystem-only and never executes scanned code. A score measures whether the harness *files* exist and are well formed. It does not measure whether an agent works better in the repo.

## Read this before quoting a number

1. **This is not a random sample of GitHub.** It is a union of cohorts, each chosen by a different rule (see [METHODOLOGY.md](../METHODOLOGY.md)). Five cohorts are star-ranked within a topic (general software, developer infrastructure, geospatial, video-game AI, agent ecosystem). One cohort, 488 repos, was **selected because it has an AI instruction file**, so its numbers are an upper bound by construction. Another 1,601 are curated early-phase repos (AI labs, exemplars, showcases). The pooled "all repos" figures below describe *this corpus*, not "the open-source world". Where it matters I give the cleanest cohort separately: **GitHub top software, 999 repos ranked by stars, not selected on any AI signal.**
2. **Low scores are not failures.** A geospatial library or a game-AI research repo has little reason to ship agent hooks. L0 means "no detectable agent harness", not "bad project".
3. **Correlation only.** Nothing here shows that a higher level produces better agent output. The corpus has no outcome data.
4. **Level thresholds are built from the same dimensions I use to describe levels.** "Higher levels have more skills and hooks" is partly true by definition. I flag where that applies.
5. **Scanner drift.** The corpus was scored with 1.12.5; the current release is 1.16.0. A full rescore (about 6,000 clones) was not run. Instead, a seeded random sample of **90 repos was rescored at the same commits**:
   - With the released **1.16.0**: 0 of 90 changed score, level or any check result; 11 changed only the *list of detected harness tools*.
   - With **current `main` of harness-score (1.16.0 plus unreleased PRs #245 and #257, at `752bd97`)**: 0 of 90 changed level, but **26 of 90 (29%) changed score** (24 up, 2 down; mean +1.5 percentage points). The changed checks were mostly sensors (SNS-01/03/04/05) and CI (CI-01/02/03), because those PRs credit Swift, Dart, C/C++, Elixir, Scala, Terraform and per-package tooling in monorepos.
   - So the headline level counts look stable, but **the sensor and CI pass rates in sections 4 and 5 (SNS-01, SNS-02, SNS-04, CI-02, CI-03) are understated relative to the next scanner release** and will rise. Harness-tool counts (section 6) are also likely to move. A 90-repo sample cannot size these shifts precisely.
   - The sample list is in [`state-of-harness/drift-sample-1.16.0.txt`](state-of-harness/drift-sample-1.16.0.txt).

## 1. The headline: most repos are invisible to agents, and the rest mostly stop at one file

| Level | Repos | Share |
|---|---:|---:|
| L0 | 4,074 | 68.1% |
| L1 Documented | 1,481 | 24.8% |
| L2 | 107 | 1.8% |
| L3 | 261 | 4.4% |
| L4 Self-correcting | 56 | 0.9% |

Median score is 36% (p10 18%, p25 24%, p75 50%, p90 64%, p99 84%).

- **97% of L0 repos (3,952 of 4,074) have no agent context file at all.** The jump from L0 to L1 is a single `AGENTS.md`-style file.
- **Among the 1,848 repos that do have an agent context file, 64.8% (1,197) have no skill and no hooks.** The file is where most teams stop.
- Only **317 repos (5.3%) reach L3 or L4**.

## 2. By cohort

| Cohort | Repos | L0 | L1 | L3+L4 | Median score | Context file | Skills | Hooks config |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **GitHub top software (by stars)** | 999 | 62.8% | 27.2% | 8.1% | 43% | 34.7% | 16.0% | 4.3% |
| Developer infrastructure (by stars) | 815 | 77.1% | 17.2% | 4.2% | 40% | 22.1% | 9.4% | 2.2% |
| Agent ecosystem (by stars) | 499 | 40.5% | 45.3% | 11.2% | 51% | 57.3% | 27.5% | 7.0% |
| Has an AI instruction file (selected on it) | 488 | 3.1% | 81.8% | 6.6% | 49% | 98.8% | 22.5% | 7.8% |
| Video-game AI (by stars) | 498 | 82.9% | 14.3% | 1.2% | 21% | 17.9% | 6.8% | 2.4% |
| Geospatial & mapping (by stars) | 1,000 | 90.7% | 8.1% | 0.9% | 28% | 8.9% | 2.2% | 0.4% |
| Curated early phases | 1,601 | 77.1% | 16.6% | 5.9% | 30% | 21.4% | 10.0% | 1.9% |
| Small topical cohorts | 79 | 60.8% | 32.9% | 6.3% | 47% | 41.8% | 15.2% | 3.8% |

Read the "Has an AI instruction file" row as a ceiling check: even when every repo is chosen *because* it already has a file, 81.8% sit at L1 and only 6.6% reach L3+.

## 3. Hooks are the rarest layer, and the L3 to L4 line

- **Hooks configuration (valid JSON): 183 repos, 3.1% of the corpus.** In the popularity-ranked software cohort it is 4.3%. Among repos with an agent context file it is 9.4%.
- Of the 183 repos with hooks, **52.5% (96) have a gate hook** that guards risky operations, and **66.1% pass the check that hook scripts exist** in the repo, so about a third reference scripts the scanner cannot find.
- Median Hooks & Guardrails score is **0% at every level from L0 to L3 and 86% at L4**. Hooks are what separates L4 from L3 (this partly follows from how L4 is defined).
- Of the 317 repos at L3+, 94 (29.7%) have a hooks configuration, so L3 is mostly reachable without them.

## 4. What separates high levels from low ones

Median score by dimension, per level (percent of available points):

| Level | Repos | Context | Skills | Hooks | Sensors | CI | Hygiene |
|---|---:|---:|---:|---:|---:|---:|---:|
| L0 | 4,074 | 10 | 0 | 0 | 30 | 29 | 85 |
| L1 | 1,481 | 45 | 0 | 0 | 75 | 79 | 85 |
| L2 | 107 | 95 | 53 | 0 | 30 | 50 | 87 |
| L3 | 261 | 100 | 53 | 0 | 100 | 79 | 100 |
| L4 | 56 | 100 | 71 | 86 | 100 | 100 | 100 |

Checks with the biggest pass-rate gap between L0-L1 (n=5,555) and L3-L4 (n=317):

| Check | L0-L1 | L3-L4 |
|---|---:|---:|
| CTX-03 Scoped rules in use | 9.3% | 100% |
| CTX-05 Rules are scoped, not all always-on | 9.2% | 99.4% |
| SKL-01 At least one agent skill defined | 5.9% | 93.1% |
| CTX-04 Rules have valid frontmatter | 8.9% | 93.4% |
| SKL-02 Skills declare name and description | 5.5% | 88.3% |
| CTX-06 No bloated rules (≤500 lines each) | 8.6% | 83.6% |
| CTX-01 Agent context file present | 26.3% | 92.1% |
| CI-03 CI runs lint / type checks | 34.3% | 90.2% |
| SNS-01 Test runner configured | 47.2% | 98.4% |

Caveat: the level rules use these same dimensions, so this table describes the model, not an independent finding. The part that *is* informative: **ordinary engineering hygiene (tests, CI running lint and types) also separates the groups**, which is expected if agent harnesses show up in repos that already have strong feedback loops.

## 5. Which fixes are most often missing

Across the 5,662 repos below L3:

| Missing | Share of repos missing it |
|---|---:|
| Gate hook for risky operations (HKS-03) | 99.3% |
| Custom subagent defined (AGT-01) | 98.3% |
| Hooks configuration (HKS-01) | 98.4% |
| Explicit workflows / commands (SKL-03) | 97.3% |
| At least one agent skill (SKL-01) | 92.6% |
| Scoped rules (CTX-03) | about 90% |

Those are advanced layers; the more actionable list is the **boring fixes anyone can make in minutes**, measured over all 5,979 repos (pass rate shown):

| Check | Pass rate | Why it matters |
|---|---:|---|
| HYG-02 `.gitignore` covers environment files | 39.0% | Stops agents and humans committing `.env` |
| CI-04 Pre-commit checks installed | 19.9% | A fast guardrail agents trip locally, before CI |
| SNS-04 Formatter configured | 38.5% | Removes style noise from agent diffs |
| SNS-02 Linter configured | 39.4% | Cheap, deterministic feedback for agents |
| CI-03 CI runs lint / type checks | 37.2% | Closes the loop on the PR |
| CI-02 CI runs the test suite | 50.1% | Half of repos have CI that never runs tests, or no CI |
| CTX-01 Agent context file | 30.9% | The L0 to L1 step |

Positive news: a committed license (85.6%), README (96.8%), no credentials in harness files (99.6%) are already near ceiling, and the check for credentials in MCP configs (HYG-04) found no violations in this corpus.

## 6. Which agent tools show up

Percent of all 5,979 repos in which the scanner detected files for each tool (a repo can match several; one shared `AGENTS.md` is read by several tools, so this is **not market share**): Claude Code 23.8%, GitHub Copilot 14.4%, Codex 11.3%, Devin 11.3%, OpenCode 10.5%, Antigravity 7.8%, Cline 6.2%, Zed 5.4%, Cursor 3.4%, Windsurf 0.4%, Continue 0.1%. **4,155 repos (69.5%) match none.** This is the least stable section across scanner versions (the 90-repo drift sample showed 11 changed tool lists).

## 7. Does popularity predict harness maturity?

Weakly, and it flattens. Using the star-ranked cohorts (n=3,890, excluding the cohort chosen on an instruction file):

| Stars | Repos | L0 | L2+ | Context file | Median score |
|---|---:|---:|---:|---:|---:|
| < 1k | 1,654 | 85.9% | 2.4% | 13.9% | 28% |
| 1k to 5k | 759 | 66.8% | 7.5% | 32.3% | 43% |
| 5k to 20k | 393 | 58.3% | 9.9% | 40.5% | 48% |
| 20k+ | 1,084 | 61.7% | 10.5% | 36.0% | 44% |

Pooled Spearman correlation between stars and score is 0.44, but **within each cohort it is only 0.13 to 0.26** (0.56 in the 79-repo small cohort). The pooled number likely reflects differences between cohorts (topic and star range) more than a within-topic effect. Treat "popular repos have better harnesses" as true up to roughly 1k stars and flat after that, in this corpus.

## Limits, in one place

- Not a random sample; cohort rules differ; stars are observed at selection time, not at scan time.
- Presence, not effectiveness. No agent success metrics, no human outcome data. The blind human-rating study (Q1 in METHODOLOGY.md) is still open, so **external validity is unproven**.
- Filesystem-only scan at pinned commits; monorepos are scanned as configured in the manifest; one scan root per entry.
- 23 repos had no complete verdict and are excluded.
- Corpus scored with 1.12.5; 90-repo drift checks against 1.16.0 and unreleased `main` only.
- Repo categories are small and uneven; cohort-level comparisons are descriptive, not tests of significance.
- Aggregates only. This report names no individual low-scoring project.

## Reproduce

```bash
npm ci
npm run analysis:state-of-harness      # regenerates analysis/state-of-harness/data.json and (formatted with Biome)
# Drift check (any repo from the sample, scoring is read-only):
npx harness-score@1.16.0 <path-to-checkout-at-pinned-commit> --json
```

Per-repository evidence lives in [`corpus/reports/`](../corpus/reports) and [`results/leaderboard.csv`](../results/leaderboard.csv).
