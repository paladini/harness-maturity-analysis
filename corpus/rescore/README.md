# Rescore runner (State of Harness)

Resumable, pinned rescore of the whole corpus with any scanner build. Used for
`analysis/state-of-harness/rescore-*.json` (issue paladini/harness-score#298).

```bash
export RESCORE_CACHE=/tmp/rescore-cache                 # checkouts live here and are deleted after each scan
npm i --prefix /tmp/hs harness-score@1.22.0              # the published scanner to pin
node -e "console.log(JSON.parse(require('fs').readFileSync('corpus/manifest.json')).entries.filter(e=>!e.scanStatus).map(e=>e.name).join('\n'))" > /tmp/all.txt
for k in 0 1 2 3; do node corpus/rescore/drive.mjs . /tmp/out /tmp/all.txt $k/4 v1220=/tmp/hs/node_modules/harness-score/dist/cli.js & done; wait
node corpus/rescore/bundle.mjs /tmp/out v1220 harness-score@1.22.0 "npm registry" 2026-12-25
```

- One result file per repo, written only when done: re-running the same command resumes. Delete a file to retry it.
- Each repo is fetched at its exact pinned commit (`pinnedClone`, same code as `corpus:run`), with the manifest's `checkoutExcludes`.
- A repo that cannot be fetched, or that the scanner refuses a complete verdict for, is recorded with a status. It is never scored as zero and never counted in rates.
- Several scanners can be passed in one call (`label=path ...`) to compare builds on the same checkout.
- `sample.py` makes the stratified sample (seed 298: at least 3 repos per category, about 5%).
