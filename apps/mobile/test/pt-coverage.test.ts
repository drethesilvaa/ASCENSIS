import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hasTranslation, translate } from '@ascensis/engine';

/** Words that are the same in pt-PT; they need no entry. */
const SAME_IN_PT = new Set(['Email', 'Push', 'Link', 'Sudoku', 'BPM', 'ASCENSIS']);

const SRC = join(__dirname, '../src');
function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === 'locales' ? [] : files(p);
    return /\.tsx?$/.test(e.name) ? [p] : [];
  });
}

describe('pt-PT coverage', () => {
  it('every literal tr("…") text has a Portuguese translation', () => {
    const re = /\btr\(\s*(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)")/g;
    const missing = new Set<string>();
    for (const f of files(SRC)) {
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(re)) {
        const text = (m[1] ?? m[2]!).replace(/\\'/g, "'");
        if (!/[A-Za-z]{2}/.test(text) || SAME_IN_PT.has(text)) continue;
        if (!hasTranslation(text) && translate('pt', text) === text) missing.add(`${text}  (${f.slice(SRC.length + 1)})`);
      }
    }
    expect([...missing]).toEqual([]);
  });
});
