import { describe, expect, it } from 'vitest';
import { customExerciseKey, getExercise, parseCustomExercise } from '../src/config/exercises.js';
import { getDiscipline, isLadderAssessment, ladderLevel } from '../src/config/disciplines.js';
import { getActivityType } from '../src/config/activities.js';

describe('catalog additions (A11)', () => {
  it('builds and parses custom exercise keys', () => {
    const key = customExerciseKey('pull', 'bodyweight', 'Ring row (feet up)');
    expect(key).toBe('custom:pull:bodyweight:ring_row_feet_up');
    expect(getExercise(key)).toMatchObject({ group: 'pull', mode: 'bodyweight', name: 'Ring row feet up' });
    expect(getExercise(key)?.benchmark).toBeUndefined();
    expect(parseCustomExercise('custom:arms:load:curl')).toBeUndefined();
    expect(parseCustomExercise('custom:pull:load:')).toBeUndefined();
  });

  it('adds judo, wrestling and karate with their own types and grade ladders', () => {
    for (const k of ['judo', 'wrestling', 'karate']) expect(getActivityType(k)?.disciplineKey).toBe(k);
    expect(ladderLevel(getDiscipline('judo')!, 'green')).toBe(3);
    expect(isLadderAssessment('karate_belt')).toBe(true);
    expect(isLadderAssessment('bjj_grappling')).toBe(false);
  });
});
