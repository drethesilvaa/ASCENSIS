import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '../src');
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? files(p) : /\.tsx?$/.test(e.name) ? [p] : [];
  });

describe('app dialogs', () => {
  it('never opens the system alert, action sheet or prompt; lib/dialog.ts is the one way', () => {
    const offenders = files(SRC).filter((f) => !f.endsWith('lib/dialog.ts') && /\bAlert\.(alert|prompt)\(|\bActionSheetIOS\b/.test(readFileSync(f, 'utf8')));
    expect(offenders.map((f) => f.slice(SRC.length + 1))).toEqual([]);
  });
});
