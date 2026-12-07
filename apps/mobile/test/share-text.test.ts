import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..', 'src');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('share sheet', () => {
  it('sends text only through lib/share.ts (translated and counted), never Share.share directly', () => {
    const offenders = files(SRC)
      .filter((f) => !f.endsWith(join('lib', 'share.ts')))
      // Images are the one other path: services/shareImage.ts hands a file to the sheet.
      .filter((f) => !f.endsWith(join('services', 'shareImage.ts')))
      .filter((f) => /\bShare\.share\(/.test(readFileSync(f, 'utf8')))
      .map((f) => relative(SRC, f));
    expect(offenders).toEqual([]);
  });
});
