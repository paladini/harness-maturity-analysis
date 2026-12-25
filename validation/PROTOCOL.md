# Human validation protocol

Status: **protocol and tooling only. No human rating exists yet.** Nothing in this
directory, and nothing derived from it, may be described as human validation until a
report produced by `analyze.mjs` from real ratings is published here. This extends the
"Blind human rating (Q1 protocol)" section of [METHODOLOGY.md](../METHODOLOGY.md) to a
statistical sample.

## Question

For each repository at its pinned commit, a rater answers once:

> Reading the repository as a developer asking "how safe would it be to turn an AI coding
> agent loose in here?", which level (L0 to L4) best describes the harness it ships for agents?

The rubric is the prose level definitions of the maturity model (see `build-packets.mjs`).
Raters get no point thresholds, check names or scores. They judge; they do not recompute.
They also give a confidence (low, medium, high), minutes spent, and a sentence of reasoning.

## Raters

- **Minimum 3, target 6** people who write software with AI coding tools. At least 3 must
  not be the maintainer or a contributor to harness-score.
- **Each repository is rated by 3 raters**, never by its own author.
- **Target 100 repositories** (20 per scanner level), so each rater reads about 50 and the
  whole study takes roughly 300 ratings at 10 to 15 minutes each (about 8 to 12 hours per
  rater). Smaller cohorts run with `--perLevel`, `--raters`, `--perItem`; below 3 raters or
  60 rated repositories the report prints INCONCLUSIVE.

## Blinding

- Raters receive a packet (HTML form) with repo URL, pinned commit and rubric only.
- Raters must not run harness-score on, or look up the leaderboard, report or site entry
  for, any packet repository before finishing it. Each row carries a `sawScanner`
  attestation; rows with `true` are dropped, not repaired.
- The corpus is public, so blinding rests on this instruction and the attestation. It is a
  stated limit, not a technical guarantee.
- The scanner key (`sample/key.json`) stays with the analyst until all ratings are in.
  `commitment.json` fixes its SHA-256, the seed and the assignments before rating starts;
  `analyze.mjs` refuses a key that does not match.
- Humans only. Ratings produced by a model are not ratings under this protocol and must not
  be entered, even as a pilot.

## Sample

`sample.mjs` draws `perLevel` repositories per scanner level (seeded, reproducible) from the
scanned corpus, excluding truncated scans, stress cases, control entries, monorepo
subpaths and the maintainer's own repositories. Levels are sampled evenly, so rare levels
are over-represented against the corpus; results describe agreement per level, not
corpus-wide prevalence.

## Analysis (fixed before data)

1. Drop rows: unblind, unassigned, duplicate, invalid or "can't rate". List them in the report.
2. Consensus per repository = median of its raters, rounded.
3. Report scanner vs consensus: exact agreement, within one level, quadratic weighted
   kappa, Spearman (mean rater level vs score percent), 95% percentile bootstrap CIs over
   repositories, and the confusion matrix.
4. Report inter-rater agreement: Krippendorff's alpha (ordinal) and mean pairwise weighted
   kappa. Scanner agreement is interpreted against this ceiling.
5. Disagreement: repositories whose raters span two or more levels are listed for a
   discussion round. The first-round ratings stay in the data; adjudicated levels, if any,
   are reported separately and labelled as such.
6. Publish the full raw table (item, repo, scanner level, each rater's level) with the report.

## Decision use

The report informs scoring model 2 (#274, #292) and the v2.1.0 release. Thresholds are not
set in advance, because no prior agreement figure exists; the report states the numbers and
the limits and the maintainers decide. Any claim in docs or release notes quotes the report
and its limits, nothing more.

## Running it

```bash
node validation/sample.mjs                       # writes validation/sample/*
node validation/build-packets.mjs                # one HTML packet per rater in validation/packets/
# send each rater only their own packet; they export <rater>.csv; collect them in a folder
node validation/analyze.mjs <ratings-dir> validation/sample validation/report.md
```
