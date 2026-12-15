import { describe, expect, it } from 'vitest';
import { translate } from '../src/i18n/index.js';

describe('multi-sentence templates', () => {
  it('translates the Together card text as one entry', () => {
    expect(translate('pt', 'Each week you are paired with a friend on one shared goal. Add a friend to join in.')).toBe(
      'Todas as semanas ficas emparelhado com um amigo numa meta em comum. Adiciona um amigo para participares.',
    );
  });
});
