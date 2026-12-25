# validation/

Kit for a blind human rating study of harness-score levels. Read [PROTOCOL.md](PROTOCOL.md).
There are no human ratings in this repository yet, so there is no validation result.

- `sample.mjs` draws the stratified, seeded sample and the rater assignments.
- `build-packets.mjs` builds one offline HTML rating form per rater (no scores inside).
- `analyze.mjs` checks the ratings, unblinds against the committed key hash and writes the report.
- `sample/` holds the committed pre-registration (`items.json`, `assignments.json`, `commitment.json`).
  `key.json` is gitignored and stays with the analyst.
- Tests: `test/validation.test.mjs` (the maths uses synthetic inputs and is never a result).
