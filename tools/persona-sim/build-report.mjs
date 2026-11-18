// Builds report.html from results.json (run run.mjs first). Usage: node build-report.mjs [results.json] [out.html]
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const results = JSON.parse(readFileSync(process.argv[2] ?? resolve(here, 'results.json'), 'utf8'));
const sh = (c) => { try { return execSync(c, { cwd: here, encoding: 'utf8' }).trim(); } catch { return ''; } };
results.meta = { date: results.totals.ranOn.slice(0, 10), commit: sh('git rev-parse --short HEAD') || 'unknown', dirty: sh('git status --porcelain -- ../../apps ../../packages').length > 0 };
const html = readFileSync(resolve(here, 'report.template.html'), 'utf8').replace('/*DATA*/', JSON.stringify(results).replace(/<\//g, '<\\/'));
writeFileSync(process.argv[3] ?? resolve(here, 'report.html'), html);
console.log('report.html', Math.round(html.length / 1024) + ' KB');
