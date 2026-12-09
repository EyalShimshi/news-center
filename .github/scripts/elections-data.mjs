// Builds the world elections list the way the apps do (app/elections-data.js), with the winners
// added, checks it, and writes it to <out-file>. GitHub's daily job publishes that file for the
// apps (.github/workflows/elections-data.yml); every build of the apps runs this too, as a test.
// A problem (Wikipedia's page changed, too few elections) fails the run, so nothing broken is
// published and GitHub emails the repository's owner.
// Usage: node elections-data.mjs <out-file>
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const data = require('../../app/elections-data.js');
const out = resolve(process.argv[2] || 'elections.json');
const UA = 'NewsCenter/1.0 (https://github.com/EyalShimshi/news-center; elections data job)';
const sleep = ms => new Promise(done => setTimeout(done, ms));

let requests = 0;
// Wikimedia asks busy clients to slow down (429) and sometimes stumbles (5xx): wait, then again.
async function fetchText(url) {
  for (let attempt = 1; ; attempt++) {
    requests++;
    try {
      const response = await fetch(url, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA }, signal: AbortSignal.timeout(30000) });
      const text = await response.text();
      if ((response.status === 429 || response.status >= 500) && attempt < 4) {
        await sleep(attempt * 5000);
        continue;
      }
      return { ok: response.ok, status: response.status, text };
    } catch (error) {
      if (attempt >= 3) throw error;
      await sleep(attempt * 3000);
    }
  }
}

const started = Date.now();
let result;
try {
  result = await data.buildElections({ fetchText, full: true });
} catch (error) {
  console.log(`::error::The elections list couldn't be built: ${error.message}`);
  process.exit(1);
}
const problems = data.validate(result);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(result));

const entries = result.entries;
const today = data.dayKey(new Date());
const coming = entries.filter(entry => entry.start && (entry.end || entry.start) >= today);
const kinds = {};
for (const entry of entries) for (const kind of entry.kinds) kinds[kind] = (kinds[kind] || 0) + 1;
const noFlag = [...new Set(entries.filter(entry => !entry.country.flag).map(entry => entry.country.name))];
const lines = [
  `## World elections: ${entries.length} elections (${coming.length} coming, ${entries.filter(entry => !entry.start).length} without a date yet)`,
  `${requests} requests in ${((Date.now() - started) / 1000).toFixed(1)} s; ${(JSON.stringify(result).length / 1024).toFixed(0)} KB.`,
  '',
  `Wikipedia's calendars: ${result.sources.map(source => `${source.year} ${source.ok ? 'read' : `(${source.note})`}`).join(', ')}.`,
  `Kinds: ${Object.entries(kinds).map(([kind, n]) => `${kind} ${n}`).join(', ')}. With winners: ${entries.filter(entry => entry.winners && entry.winners.length).length}.`,
  noFlag.length ? `Without a flag: ${noFlag.join(', ')}.` : 'Every place has a flag.',
  '',
  '| Date | Place | Election |',
  '| --- | --- | --- |',
  ...coming.slice(0, 12).map(entry => {
    const words = data.describe(entry);
    return `| ${entry.start}${entry.approx ? ' (about)' : ''} | ${entry.country.name} (${entry.country.en}) | ${[words.title, words.round].filter(Boolean).join(', ')} – ${entry.office} |`;
  }),
  '',
  problems.length ? `**Problems:** ${problems.join('; ')}` : 'No problems.',
];
console.log(lines.join('\n'));
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
for (const problem of problems) console.log(`::error::${problem}`);
process.exitCode = problems.length ? 1 : 0;
