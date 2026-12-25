# State of Harness 2026

**What 5,954 open-source repositories look like to an AI coding agent.**

- Snapshot: corpus rescored on **2026-12-25** with the published **`harness-score@1.22.0`** (npm, gitHead `4bf3c23`). The first run (2026-12-09, `1.12.5`) is kept for comparison; section "What changed since the 1.12.5 run" says what moved and why.
- Sample: **5,954 repositories** with a complete score out of 6,002 pinned. 48 are excluded: 23 had no complete verdict in the first run, 24 more no longer serve their pinned commit from the manifest origin, and 1 is refused by the scanner (see Limits). Every repo is pinned to an exact commit in [`corpus/manifest.json`](../corpus/manifest.json).
- Reproduce every number: `npm run analysis:state-of-harness` (reads [`state-of-harness/rescore-1.22.0.json`](state-of-harness/rescore-1.22.0.json), `corpus/manifest.json` and `results/leaderboard.csv`; output in [`state-of-harness/data.json`](state-of-harness/data.json)). The 1.12.5 numbers are still reproducible: `SOH_SOURCE=reports node corpus/state-of-harness.mjs` writes `data-1.12.5.json`.
- harness-score is deterministic, filesystem-only and never executes scanned code. A score measures whether the harness *files* exist and are well formed. It does not measure whether an agent works better in the repo.

## Read this before quoting a number

1. **This is not a random sample of GitHub.** It is a union of cohorts, each chosen by a different rule (see [METHODOLOGY.md](../METHODOLOGY.md)). Five cohorts are star-ranked within a topic (general software, developer infrastructure, geospatial, video-game AI, agent ecosystem). One cohort, 483 scored repos, was **selected because it has an AI instruction file**, so its numbers are an upper bound by construction. Another 1,594 are curated early-phase repos (AI labs, exemplars, showcases). The pooled "all repos" figures below describe *this corpus*, not "the open-source world". Where it matters I give the cleanest cohort separately: **GitHub top software, 997 repos ranked by stars, not selected on any AI signal.**
2. **Low scores are not failures.** A geospatial library or a game-AI research repo has little reason to ship agent hooks. L0 means "no detectable agent harness", not "bad project".
3. **Correlation only.** Nothing here shows that a higher level produces better agent output. The corpus has no outcome data.
4. **Level thresholds are built from the same dimensions I use to describe levels.** "Higher levels have more skills and hooks" is partly true by definition. I flag where that applies.
5. **Scanner version matters, and this edition is not comparable line by line with the 1.12.5 edition.** Between 1.12.5 and 1.22.0 the scanner added credit for more languages and tools (sensors, CI), stopped a false credit in CI-03, and detects more agent tools. Of the 5,954 repos scored in both runs, **5,920 (99.4%) keep their level**, 4,361 (73%) keep their exact score percent, and the mean change is +1.3 percentage points. Details, with the reasons, are in the section "What changed since the 1.12.5 run".

## 1. The headline: most repos are invisible to agents, and the rest mostly stop at one file

| Level | Repos | Share |
|---|---:|---:|
| L0 | 4,061 | 68.2% |
| L1 Documented | 1,470 | 24.7% |
| L2 | 81 | 1.4% |
| L3 | 280 | 4.7% |
| L4 Self-correcting | 62 | 1.0% |

Median score is 39% (p10 18%, p25 25%, p75 50%, p90 64%, p99 85%).

- **97% of L0 repos (3,941 of 4,061) have no agent context file at all.** The jump from L0 to L1 is a single `AGENTS.md`-style file.
- **Among the 1,832 repos that do have an agent context file, 64.6% (1,183) have no skill and no hooks.** The file is where most teams stop.
- Only **342 repos (5.7%) reach L3 or L4**.

## 2. By cohort

| Cohort | Repos | L0 | L1 | L3+L4 | Median score | Context file | Skills | Hooks config |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **GitHub top software (by stars)** | 997 | 62.8% | 27.2% | 8.7% | 44% | 34.6% | 16.0% | 4.2% |
| Developer infrastructure (by stars) | 814 | 76.9% | 17.4% | 4.8% | 42% | 22.0% | 9.3% | 2.2% |
| Agent ecosystem (by stars) | 494 | 40.7% | 44.9% | 11.7% | 51% | 57.1% | 27.5% | 7.1% |
| Has an AI instruction file (selected on it) | 483 | 3.1% | 81.6% | 8.3% | 50% | 98.8% | 22.6% | 7.9% |
| Video-game AI (by stars) | 493 | 83.2% | 14.2% | 1.4% | 22% | 17.6% | 6.9% | 2.2% |
| Geospatial & mapping (by stars) | 1,000 | 90.7% | 8.1% | 0.9% | 30% | 8.9% | 2.2% | 0.4% |
| Curated early phases | 1,594 | 77.0% | 16.6% | 6.1% | 31% | 21.3% | 9.9% | 1.9% |
| Small topical cohorts | 79 | 60.8% | 31.6% | 7.6% | 49% | 41.8% | 17.7% | 3.8% |

Read the "Has an AI instruction file" row as a ceiling check: even when every repo is chosen *because* it already has a file, 81.6% sit at L1 and only 8.3% reach L3+.

## 3. Hooks are the rarest layer, and the L3 to L4 line

- **Hooks configuration (valid JSON): 182 repos, 3.1% of the corpus.** In the popularity-ranked software cohort it is 4.2%. Among repos with an agent context file it is 9.4%.
- Of the 182 repos with hooks, **54.9% (100) have a gate hook** that guards risky operations, and **69.2% pass the check that hook scripts exist** in the repo, so about a third reference scripts the scanner cannot find.
- Median Hooks & Guardrails score is **0% at every level from L0 to L3 and 86% at L4**. Hooks are what separates L4 from L3 (this partly follows from how L4 is defined).
- Of the 342 repos at L3+, 100 (29.2%) have a hooks configuration, so L3 is mostly reachable without them.

## 4. What separates high levels from low ones

Median score by dimension, per level (percent of available points):

| Level | Repos | Context | Skills | Hooks | Sensors | CI | Hygiene |
|---|---:|---:|---:|---:|---:|---:|---:|
| L0 | 4,061 | 10 | 0 | 0 | 40 | 29 | 85 |
| L1 | 1,470 | 45 | 0 | 0 | 80 | 57 | 85 |
| L2 | 81 | 90 | 53 | 0 | 40 | 29 | 90 |
| L3 | 280 | 100 | 53 | 0 | 100 | 79 | 95.5 |
| L4 | 62 | 100 | 71 | 86 | 100 | 100 | 100 |

Checks with the biggest pass-rate gap between L0-L1 (n=5,531) and L3-L4 (n=342):

| Check | L0-L1 | L3-L4 |
|---|---:|---:|
| CTX-03 Scoped rules in use | 9.3% | 100% |
| CTX-05 Rules are scoped, not all always-on | 9.2% | 99.4% |
| SKL-01 At least one agent skill defined | 5.8% | 93.0% |
| CTX-04 Rules have valid frontmatter | 8.8% | 92.7% |
| SKL-02 Skills declare name and description | 5.5% | 88.6% |
| CTX-06 No bloated rules (≤500 lines each) | 8.6% | 84.2% |
| CTX-01 Agent context file present | 26.1% | 91.8% |
| CI-03 CI runs lint / type checks | 28.0% | 81.6% |
| SNS-01 Test runner configured | 55.4% | 98.2% |

Caveat: the level rules use these same dimensions, so this table describes the model, not an independent finding. The part that *is* informative: **ordinary engineering hygiene (tests, CI running lint and types) also separates the groups**, which is expected if agent harnesses show up in repos that already have strong feedback loops.

## 5. Which fixes are most often missing

Across the 5,612 repos below L3:

| Missing | Share of repos missing it |
|---|---:|
| Gate hook for risky operations (HKS-03) | 98.8% |
| Custom subagent defined (AGT-01) | 98.2% |
| Hooks configuration (HKS-01) | 98.5% |
| Explicit workflows / commands (SKL-03) | 97.4% |
| At least one agent skill (SKL-01) | 93.0% |
| Scoped rules (CTX-03) | 89.4% |

Those are advanced layers; the more actionable list is the **boring fixes anyone can make in minutes**, measured over all 5,954 repos (pass rate shown):

| Check | Pass rate | Why it matters |
|---|---:|---|
| HYG-02 `.gitignore` covers environment files | 38.9% | Stops agents and humans committing `.env` |
| CI-04 Pre-commit checks installed | 19.9% | A fast guardrail agents trip locally, before CI |
| SNS-04 Formatter configured | 47.3% | Removes style noise from agent diffs |
| SNS-02 Linter configured | 43.0% | Cheap, deterministic feedback for agents |
| CI-03 CI runs lint / type checks | 30.8% | Closes the loop on the PR |
| CI-02 CI runs the test suite | 50.6% | Half of repos have CI that never runs tests, or no CI |
| CTX-01 Agent context file | 30.8% | The L0 to L1 step |

Positive news: a committed license (88.7%), README (96.8%), no credentials in harness files (99.6%) are already near ceiling, and the check for credentials in MCP configs (HYG-04) found no violations in this corpus.

## 6. Which agent tools show up

Percent of all 5,954 repos in which the scanner detected files for each tool (a repo can match several; one shared `AGENTS.md` is read by several tools, so this is **not market share**): Claude Code 23.7%, GitHub Copilot 14.3%, Codex 11.4%, Devin 11.3%, OpenCode 10.5%, Cline 10.2%, Antigravity 7.6%, Kiro 5.6%, Kilo 5.5%, Junie 5.4%, Zed 5.4%, Cursor 3.4%, Gemini CLI 2.9%, Windsurf 0.4%, Continue 0.1%, Grok Build 0.1%. **4,139 repos (69.5%) match none.** This is the least stable section across scanner versions: 484 of the 5,954 repos have a different detected-tool list than in the 1.12.5 run, mostly because the scanner now knows more tools (Kiro, Kilo, Junie, Gemini CLI and others).

## 7. Does popularity predict harness maturity?

Weakly, and it flattens. Using the star-ranked cohorts (n=3,877, excluding the cohort chosen on an instruction file):

| Stars | Repos | L0 | L2+ | Context file | Median score |
|---|---:|---:|---:|---:|---:|
| < 1k | 1,648 | 85.9% | 2.3% | 13.8% | 30% |
| 1k to 5k | 756 | 67.1% | 7.4% | 32.0% | 43% |
| 5k to 20k | 391 | 58.3% | 10.0% | 40.4% | 48% |
| 20k+ | 1,082 | 61.7% | 10.6% | 35.9% | 45% |

Pooled Spearman correlation between stars and score is 0.44, but **within each cohort it is only 0.14 to 0.27** (0.53 in the 79-repo small cohort). The pooled number likely reflects differences between cohorts (topic and star range) more than a within-topic effect. Treat "popular repos have better harnesses" as true up to roughly 1k stars and flat after that, in this corpus.

## What changed since the 1.12.5 run

The first edition of this report scored the corpus with `harness-score@1.12.5` (2026-12-09). This edition rescored the same pinned commits with `1.22.0`. Of the 5,954 repos with a complete score in both runs ([`state-of-harness/rescore-comparison.json`](state-of-harness/rescore-comparison.json)):

- **Level:** 5,920 (99.4%) are unchanged. 33 moved up (23 from L2 to L3, 3 from L3 to L4, 3 from L2 to L4, 2 from L0 to L1, 1 from L1 to L2, 1 from L1 to L3) and 1 moved down (L3 to L1). Overall L3 grew from 261 to 280 and L4 from 56 to 62.
- **Score:** 4,361 (73%) have the same percent. 1,275 went up and 318 went down. Mean change +1.3 points, median 0, range -7 to +23.
- **Why scores rose:** sensors and formatters are credited for more ecosystems. Pass rates moved: SNS-01 tests 49.6% to 57.7%, SNS-04 formatter 38.4% to 47.3%, SNS-02 linter 39.4% to 43.0%, CI-01 CI present 68.4% to 71.3%, license (HYG-05) 85.7% to 88.7%. These come from scanner releases between 1.12.5 and 1.22.0 that recognise languages and tools such as Dart, Swift, C and C++, Elixir, Scala, Terraform, and tooling declared per package in a monorepo.
- **Why one pass rate fell:** CI-03 (CI runs lint or type checks) dropped from 37.3% to 30.8%. In 416 repos the old run passed it, and in 401 of those the recorded evidence was the token `rector`, which is not a lint tool; a short-keyword match is the likely cause. The later scanner no longer gives that credit. The other 15 repos matched a plain word such as `lint`, `ruff`, `tsc` or `flake8`; in the 6 I opened, the old credit came from a comment or a commit-lint step, not from CI running a lint or type check.
- **CI-02** (CI runs tests) moved both ways (+90, -69 repos) for the same kind of reason, and its overall pass rate is about the same (50.2% to 50.6%).
- **One level drop** (L3 to L1) is a repo whose rule discovery now finds 16 rule files instead of 9, one of which has no frontmatter, so CTX-04 fails.
- **Detected-tool lists** changed in 484 repos.

Read this as: the headline level counts are stable (68% L0, 25% L1, 6% L3+). The sensor and CI figures in sections 4 and 5 should not be compared directly with the first edition.

The first edition's scanner-drift sample (90 repos, 1.16.0 and unreleased `main`) is superseded by this full rescore.

## Limits, in one place

- Not a random sample; cohort rules differ; stars are observed at selection time, not at scan time.
- Presence, not effectiveness. No agent success metrics, no human outcome data. The blind human-rating study (Q1 in METHODOLOGY.md) is still open, so **external validity is unproven**.
- Filesystem-only scan at pinned commits; monorepos are scanned as configured in the manifest; one scan root per entry.
- 48 of the 6,002 pinned repos are excluded and never counted as zero: 23 had no complete verdict in the first run, 24 no longer serve their pinned commit from the manifest origin (for example moved, deleted or made private), and 1 (a repo with a symlink in a test fixture that points outside the repo) is refused by the current scanner as an incomplete verdict, where 1.12.5 had scored it. The pass rates are therefore over 5,954 repos.
- Scored with `harness-score@1.22.0`. A different scanner version will give somewhat different sensor, CI and tool-detection numbers (see the section above).
- Known scanner imprecision that touches these numbers: HYG-08 fails a few repos because of obvious placeholder tokens in example MCP configs ([#339](https://github.com/paladini/harness-score/issues/339)); 5 of 5,954 repos changed on it, so the effect is negligible.
- Repo categories are small and uneven; cohort-level comparisons are descriptive, not tests of significance.
- Aggregates only. This report names no individual low-scoring project.

## Reproduce

```bash
npm ci
npm run analysis:state-of-harness      # regenerates analysis/state-of-harness/data.json from the 1.22.0 results
node corpus/rescore-compare.mjs        # regenerates the 1.12.5 -> 1.22.0 comparison
# Re-score any repo at its pinned commit (scoring is read-only):
npx harness-score@1.22.0 <path-to-checkout-at-pinned-commit> --json
```

The rescore itself (pinned shallow fetch per repo, scan, per-repo result file, resume after interruption, failures recorded with a reason and never scored) is in [`corpus/rescore/`](../corpus/rescore). About 6,000 clones took roughly 95 minutes with 4 parallel jobs.

Per-repository results for this edition are in [`state-of-harness/rescore-1.22.0.json`](state-of-harness/rescore-1.22.0.json); the 1.12.5 evidence stays in [`corpus/reports/`](../corpus/reports) and [`results/leaderboard.csv`](../results/leaderboard.csv).
