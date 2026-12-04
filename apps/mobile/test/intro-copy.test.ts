import { readFileSync } from 'node:fs';
import { translate } from '@ascensis/engine';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

describe('introduction wording', () => {
  it('has Portuguese for every title, body and button written in it', () => {
    const sources = ['components/game/Tutorial.tsx', 'components/game/IntroConnect.tsx', 'app/(app)/settings/guide.tsx', 'app/(setup)/index.tsx', 'app/(auth)/sign-up.tsx'].map(read).join('\n');
    const text = [...sources.matchAll(/\b(?:title|body|label|subtitle|description)="([^"]+)"/g)].map((m) => m[1]!);
    // Words that are the same in both languages.
    const same = new Set(['Online', 'Email']);
    expect(text.length).toBeGreaterThan(40);
    expect([...new Set(text)].filter((s) => !same.has(s) && translate('pt', s) === s)).toEqual([]);
  });
});
