import { describe, expect, it } from 'vitest';
import { focusTarget, insertSet } from '../src/lib/setRows';

const set = (exerciseKey: string, reps = 5) => ({ exerciseKey, reps });

describe('adding a set', () => {
  it('puts a new exercise at the end and reports its row', () => {
    const { sets, index } = insertSet([set('squat'), set('squat')], set('bench'));
    expect(sets.map((s) => s.exerciseKey)).toEqual(['squat', 'squat', 'bench']);
    expect(index).toBe(2);
  });

  it('keeps sets of one exercise together and reports the inserted row', () => {
    const { sets, index } = insertSet([set('squat'), set('bench'), set('row')], set('squat', 3));
    expect(sets.map((s) => s.exerciseKey)).toEqual(['squat', 'squat', 'bench', 'row']);
    expect(index).toBe(1);
    expect(sets[1]?.reps).toBe(3);
  });

  it('adds the first set to an empty list at row 0', () => {
    expect(insertSet([], set('squat')).index).toBe(0);
  });
});

describe('focusing the new set', () => {
  it('asks for nothing without a request (first render, template or watch fill)', () => {
    expect(focusTarget(null, [set('squat')])).toBe('drop');
  });

  it('focuses once the new row is in the list', () => {
    const before = [set('squat')];
    const { sets, index } = insertSet(before, set('bench'));
    const request = { index, exerciseKey: 'bench' };
    expect(focusTarget(request, before)).toBe('wait');
    expect(focusTarget(request, sets)).toBe('focus');
  });

  it('gives up when the row was removed or replaced before it showed', () => {
    expect(focusTarget({ index: 1, exerciseKey: 'bench' }, [set('squat'), set('row')])).toBe('drop');
  });

  it('two exercises in a row each point at their own new row', () => {
    const first = insertSet([set('squat')], set('bench'));
    const second = insertSet(first.sets, set('row'));
    expect(focusTarget({ index: first.index, exerciseKey: 'bench' }, first.sets)).toBe('focus');
    expect(focusTarget({ index: second.index, exerciseKey: 'row' }, second.sets)).toBe('focus');
    expect(second.index).toBe(2);
  });
});
