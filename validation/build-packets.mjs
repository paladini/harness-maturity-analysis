#!/usr/bin/env node
// One self-contained HTML rating form per rater: validation/packets/<rater>.html.
// A packet holds only repo URL + commit + rubric. It never contains levels, scores or reports.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dir = process.argv[2] ?? join(here, 'sample');
const out = process.argv[3] ?? join(here, 'packets');

export const RUBRIC = [
  [
    0,
    'Unharnessed',
    'Nothing for an agent: no context file, no rules, no enforced checks. Every session starts from scratch.',
  ],
  [
    1,
    'Documented',
    'A substantive context file (AGENTS.md or equivalent): what the project is, how to build and test, the conventions.',
  ],
  [
    2,
    'Guided',
    'Guidance has structure: scoped rules, and the start of procedural knowledge (skills, commands, subagents) or hooks. Basics like ignored env files and no committed secrets hold.',
  ],
  [
    3,
    'Sensing',
    'The feedback loop exists: tests an agent can run, a linter, type checking, and CI that re-verifies every push.',
  ],
  [
    4,
    'Self-correcting',
    'The loop closes at runtime: gate hooks block destructive actions, feedback hooks lint and format on every edit, and guides, sensors and guardrails all cover the repo.',
  ],
];

const esc = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function packetHtml(rater, items) {
  const rubric = RUBRIC.map(([n, name, d]) => `<li><b>L${n} ${esc(name)}</b> — ${esc(d)}</li>`).join('');
  const data = JSON.stringify({ rater, items }).replace(/</g, '\\u003c');
  return `<!doctype html><meta charset="utf-8"><title>Rating packet ${esc(rater)}</title>
<style>body{font:15px/1.5 system-ui;max-width:760px;margin:2rem auto;padding:0 1rem}fieldset{margin:1rem 0}textarea{width:100%}code{background:#eee;padding:0 4px}.warn{background:#fff3cd;padding:.6rem;border-radius:6px}button{margin-right:.5rem}</style>
<h1>Harness maturity rating — ${esc(rater)}</h1>
<p class="warn"><b>Blind rating.</b> Do not run harness-score, open its reports, its leaderboard or its website for any repository in this packet before you finish. Rate only from the repository itself. If you have already seen a result for a repo, tick the box on that repo.</p>
<p><b>Question:</b> reading the repository at the pinned commit, as a developer asking <i>“how safe would it be to turn an AI coding agent loose in here?”</i>, which level best describes the harness the repo ships for agents? Judge by your own reading; do not try to reproduce a point score.</p>
<ol>${rubric}</ol>
<p>Look at: README, root context files (AGENTS.md, CLAUDE.md, …), tool folders (<code>.cursor/</code>, <code>.claude/</code>, <code>.github/</code>, …), CI config, tests, linters, hooks. Budget about 10–15 minutes per repo. Use “can't rate” only if the repo cannot be opened.</p>
<div id="app"></div>
<script>
const DATA=${data};const KEY='rating-'+DATA.rater;
let st=JSON.parse(localStorage.getItem(KEY)||'{}');let i=Number(st._i||0);
const app=document.getElementById('app');
function save(){st._i=i;localStorage.setItem(KEY,JSON.stringify(st))}
function render(){
 const it=DATA.items[i];const r=st[it.id]||{};
 if(!r.start){r.start=Date.now();st[it.id]=r;save()}
 app.innerHTML='<h2>Repo '+(i+1)+' of '+DATA.items.length+'</h2><p><a target="_blank" rel="noopener" href="'+it.repoUrl.replace(/\\.git$/,'')+'/tree/'+it.commit+'">'+it.repoUrl+'</a> @ <code>'+it.commit.slice(0,10)+'</code></p>'
 +'<fieldset><legend>Level</legend>'+[0,1,2,3,4].map(n=>'<label><input type="radio" name="lv" value="'+n+'" '+(r.level===String(n)?'checked':'')+'> L'+n+'</label> ').join('')+'<label><input type="radio" name="lv" value="na" '+(r.level==='na'?'checked':'')+'> can\\'t rate</label></fieldset>'
 +'<fieldset><legend>Confidence</legend>'+[1,2,3].map(n=>'<label><input type="radio" name="cf" value="'+n+'" '+(r.conf===String(n)?'checked':'')+'> '+['low','medium','high'][n-1]+'</label> ').join('')+'</fieldset>'
 +'<label><input type="checkbox" id="seen" '+(r.seen?'checked':'')+'> I had already seen a harness-score result for this repo</label>'
 +'<p>Reasoning (a sentence or two, what you saw):<br><textarea id="why" rows="3">'+(r.why||'').replace(/</g,'&lt;')+'</textarea></p>'
 +'<button id="prev">Back</button><button id="next">'+(i===DATA.items.length-1?'Finish':'Save &amp; next')+'</button> <button id="exp">Export CSV</button>';
 const grab=()=>{const q=n=>(document.querySelector('input[name='+n+']:checked')||{}).value;r.level=q('lv');r.conf=q('cf');r.seen=document.getElementById('seen').checked;r.why=document.getElementById('why').value;st[it.id]=r;save()};
 document.getElementById('prev').onclick=()=>{grab();if(i>0){i--;render()}};
 document.getElementById('next').onclick=()=>{grab();if(r.level===undefined){alert('Pick a level first.');return}r.end=Date.now();r.mins=(r.mins||0)+Math.round((Date.now()-r.start)/6000)/10;r.start=Date.now();st[it.id]=r;save();if(i<DATA.items.length-1){i++;render()}else exp()};
 document.getElementById('exp').onclick=()=>{grab();exp()};
}
function exp(){
 const q=s=>'"'+String(s??'').replace(/"/g,'""')+'"';
 const rows=['item,rater,level,confidence,minutes,sawScanner,notes'];
 for(const it of DATA.items){const r=st[it.id];if(!r||r.level===undefined)continue;rows.push([it.id,DATA.rater,r.level==='na'?'':r.level,r.conf||'',r.mins||'',r.seen?'true':'false',q(r.why)].join(','))}
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([rows.join('\\n')+'\\n'],{type:'text/csv'}));a.download=DATA.rater+'.csv';a.click();
}
render();
</script>`;
}

function main() {
  const items = new Map(JSON.parse(readFileSync(join(dir, 'items.json'), 'utf8')).map((i) => [i.id, i]));
  const assignments = JSON.parse(readFileSync(join(dir, 'assignments.json'), 'utf8'));
  mkdirSync(out, { recursive: true });
  for (const [rater, ids] of Object.entries(assignments)) {
    const list = ids.map((id) => ({ id, repoUrl: items.get(id).repoUrl, commit: items.get(id).commit }));
    writeFileSync(join(out, `${rater}.html`), packetHtml(rater, list));
  }
  console.log(`wrote ${Object.keys(assignments).length} packets to ${out}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
