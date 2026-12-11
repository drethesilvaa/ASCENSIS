import { describe, expect, it } from 'vitest';
import { IMPERIAL_UNITS, METRIC_UNITS, translate } from '@ascensis/engine';
import { availableStickers, canShare, capRows, distanceStats, fitLabel, groupSets, defaultSticker, hasLiftSheet, hasRoundTally, rowSplit, showsRate, hasWeights, hasWodBoard, tallyGroups, recordFigure, recordName, lastPartSplit, liftRows, mapRegion, placeOf, STICKER_NAMES, tileLabel, withHeartRate, withWeights, wodRows } from '../src/components/share/logic';
import { heroOf } from '../src/components/share/hero';

const stats = [{ label: 'Distance', value: '5.11 km' }, { label: 'Pace', value: '7:17 /km' }, { label: 'Time', value: '37m' }];
const heartRate = { label: 'Avg heart rate', value: '181 bpm' };

describe('share designs', () => {
  it('offers a session with every kind of data every design', () => {
    const ids = availableStickers({ stats: [...stats, { label: 'Elevation', value: '12 m' }, { label: 'Rounds', value: '8' }], route: 'abc', splits: [440, 430], lifts: [{ exerciseKey: 'back_squat', sets: [{ reps: 5, weightKg: 100 }] }], wod: { name: 'Fran', movements: [] }, records: [{ label: 'Longest run', value: '10 km', weight: false }], typeKey: 'judo', bjj: { strip: [{}], belt: {}, technique: 'Knee slice', competition: {} }, place: { town: 'Seixal', area: 'Setúbal' }, trophies: [{}, {}], legs: [{}, {}], rivalry: {} });
    expect(ids).toEqual(Object.keys(STICKER_NAMES));
  });

  it('leads with a trophy the session unlocked, and a trophy card has only its medal', () => {
    expect(defaultSticker({ stats, records: [{ label: 'Longest run', value: '10 km', weight: false }], trophies: [{}] })).toBe('trophy');
    expect(availableStickers({ stats })).not.toContain('trophy');
    expect(availableStickers({ kind: 'trophy', stats: [], trophies: [{}] })).toEqual(['trophy']);
    expect(availableStickers({ kind: 'trophy', stats: [], trophies: [{}], shelf: { trophies: [{}, {}] } })).toEqual(['trophy', 'shelf', 'pick']);
    // A finished rivalry has only its head-to-head, and opens on it.
    expect(availableStickers({ kind: 'rivalry', stats: [], rivalry: {} })).toEqual(['versus']);
    expect(defaultSticker({ kind: 'rivalry', stats: [], rivalry: {} })).toBe('versus');
    expect(availableStickers({ stats, trophies: [{}] })).not.toContain('shelf');
  });

  it('leaves out route, splits and grid designs when the session has no data for them', () => {
    expect(availableStickers({ stats })).toEqual(['bold', 'big', 'row', 'stack', 'capsules', 'edge', 'table', 'startTime', 'receipt']);
    expect(availableStickers({ stats: [stats[2]!] })).toEqual(['bold', 'capsules', 'startTime', 'receipt']);
  });

  it('has no start time or ticket for a test result', () => {
    const ids = availableStickers({ kind: 'assessment', stats: stats.slice(0, 2) });
    expect(ids).not.toContain('startTime');
    expect(ids).not.toContain('receipt');
  });

  it('adds heart rate only when switched on, which can complete the grid', () => {
    expect(withHeartRate({ stats, heartRate }, false).stats).toEqual(stats);
    expect(withHeartRate({ stats, heartRate: null }, true).stats).toEqual(stats);
    const on = withHeartRate({ stats, heartRate }, true);
    expect(on.stats.at(-1)).toEqual(heartRate);
    expect(availableStickers(on)).toContain('grid');
  });
});

describe('the part kilometre', () => {
  it('is what is left of the session after the full kilometres', () => {
    const part = lastPartSplit([440, 430], 2.5, 1090)!;
    expect(part.km).toBeCloseTo(0.5);
    expect(part.secPerKm).toBeCloseTo(440);
  });

  it('is not told when stops make the pace unbelievable, or there is nothing left over', () => {
    expect(lastPartSplit([440, 430], 2.5, 1600)).toBeNull();
    expect(lastPartSplit([440, 430], 2.01, 874)).toBeNull();
    expect(lastPartSplit([440], 2.4, 1000)).toBeNull();
    expect(lastPartSplit(null, 2.5, 1090)).toBeNull();
  });
});

describe('the town sticker', () => {
  it('names the town and the area around it, never the district or street', () => {
    const address = { city: 'Seixal', district: 'Amora', street: 'Rua A', subregion: 'Seixal', region: 'Setúbal', country: 'Portugal' };
    expect(placeOf([address])).toEqual({ town: 'Seixal', area: 'Setúbal' });
  });

  it('falls back to the wider names, without repeating the town', () => {
    expect(placeOf([{ city: null, subregion: 'Lisboa', region: 'Lisboa', country: 'Portugal' }])).toEqual({ town: 'Lisboa', area: 'Portugal' });
    expect(placeOf([{ city: '', region: 'Setúbal' }])).toBeNull();
    expect(placeOf([])).toBeNull();
  });
});

describe('the area a map image shows', () => {
  const route = [{ latitude: 38.6, longitude: -9.12 }, { latitude: 38.62, longitude: -9.1 }];
  const size = { width: 360, height: 640 };
  const frame = { width: 0.76, height: 0.42, centerY: 0.62 };

  it('puts the route inside its frame, below the title', () => {
    const region = mapRegion(route, size, frame)!;
    const top = region.latitude + region.latitudeDelta / 2;
    const y = (latitude: number) => (top - latitude) / region.latitudeDelta;
    expect(y(38.61)).toBeCloseTo(0.62);
    expect(y(38.62)).toBeGreaterThanOrEqual(0.62 - 0.21 - 1e-9);
    expect(y(38.6)).toBeLessThanOrEqual(0.62 + 0.21 + 1e-9);
    expect(0.02 / region.longitudeDelta).toBeLessThanOrEqual(0.76 + 1e-9);
  });

  it('does not zoom in past a few hundred metres, and needs a line to draw', () => {
    const dot = [route[0]!, route[0]!];
    expect(mapRegion(dot, size, frame)!.latitudeDelta).toBeCloseTo(0.0064);
    expect(mapRegion([route[0]!], size, frame)).toBeNull();
  });
});

describe('distance figures', () => {
  const read = (typeKey: string, km: number, sec: number, units = METRIC_UNITS) => distanceStats(typeKey, km, sec, units, 'en-GB').map((s) => s.value);

  it('reads each sport its own way', () => {
    expect(read('running', 5, 1500)).toEqual(['5.00 km', '5:00 /km']);
    expect(read('cycling', 30, 3600)).toEqual(['30.00 km', '30.0 km/h']);
    expect(read('handcycling', 20, 3600)).toEqual(['20.00 km', '20.0 km/h']);
    expect(read('swimming', 1.5, 1800)).toEqual(['1,500 m', '2:00 /100 m']);
    expect(read('rowing', 8, 1920)).toEqual(['8,000 m', '2:00 /500 m']);
    expect(read('rowing', 2, 450, IMPERIAL_UNITS)).toEqual(['2,000 m', '1:53 /500 m']);
  });

  it('gives no pace to snow, surf, team or racket sports', () => {
    for (const typeKey of ['skiing', 'surfing', 'football', 'tennis', 'other_sport']) expect(read(typeKey, 3, 3600)).toEqual(['3.00 km']);
  });

  it('gives session screens the same rule', () => {
    expect(rowSplit(8, 1920)).toBe('2:00');
    expect(['running', 'walking', 'wheelchair_racing', 'cycling', 'handcycling', 'rowing'].every(showsRate)).toBe(true);
    expect(['skiing', 'swimming', 'para_swimming', 'surfing', 'football', 'tennis', 'other_sport'].some(showsRate)).toBe(false);
  });

  it('uses the athlete’s units', () => {
    expect(read('running', 8.04672, 2400, IMPERIAL_UNITS)).toEqual(['5.00 mi', '8:00 /mi']);
    expect(read('cycling', 16.09344, 3600, IMPERIAL_UNITS)).toEqual(['10.00 mi', '10.0 mph']);
    expect(read('swimming', 0.9144, 1200, IMPERIAL_UNITS)).toEqual(['1,000 yd', '2:00 /100 yd']);
  });
});

describe('the lift sheet', () => {
  const sets = [
    { exerciseKey: 'back_squat', reps: 10, weightKg: 60, isWarmup: true },
    { exerciseKey: 'back_squat', reps: 5, weightKg: 100 },
    { exerciseKey: 'back_squat', reps: 3, weightKg: 120 },
    { exerciseKey: 'pull_up', reps: 8, weightKg: 0 },
    { exerciseKey: 'pull_up', reps: 8, weightKg: 0 },
    { exerciseKey: 'plank', reps: 0, weightKg: 0, holdSec: 90 },
    { exerciseKey: 'pull_up', reps: 5, weightKg: 10 },
  ];

  it('writes one line per exercise, warm-ups left out, the best set marked when they differ', () => {
    const rows = liftRows(groupSets(sets), 'kg', 'en-GB', true);
    expect(rows.map((r) => [r.key, r.sets, r.top, r.varied])).toEqual([
      ['back_squat', 2, '3 × 120 kg', true],
      ['pull_up', 3, '5 × +10 kg', true],
      ['plank', 1, '1:30', false],
    ]);
  });

  it('drops every load and the volume when weights are switched off', () => {
    expect(liftRows(groupSets(sets), 'kg', 'en-GB', false).map((r) => r.top)).toEqual(['5 reps', '8 reps', '1:30']);
    const data = { stats: [{ label: 'Volume', value: '860 kg' }, { label: 'Sets', value: '6' }], lifts: groupSets(sets) };
    expect(withWeights(data, false).stats.map((s) => s.label)).toEqual(['Sets']);
    expect(withWeights(data, true)).toBe(data);
  });

  it('converts to pounds', () => {
    expect(liftRows([{ exerciseKey: 'deadlift', sets: [{ reps: 5, weightKg: 100 }] }], 'lb', 'en-GB', true)[0]!.top).toBe('5 × 220.5 lb');
  });

  it('is for lifting and core sessions, and offers its sticker when there are sets', () => {
    expect(['strength_training', 'bodyweight_training', 'seated_strength', 'core_training'].every(hasLiftSheet)).toBe(true);
    expect(hasLiftSheet('wod')).toBe(false);
    expect(availableStickers({ stats, lifts: groupSets(sets) })[0]).toBe('lifts');
    expect(availableStickers({ stats })).not.toContain('lifts');
  });

  it('never hides a single line behind a count', () => {
    expect(capRows([1, 2, 3], 3)).toEqual({ shown: [1, 2, 3], hidden: 0 });
    expect(capRows([1, 2, 3, 4], 3)).toEqual({ shown: [1, 2], hidden: 2 });
    expect(translate('pt', '+2 more')).not.toContain('more');
  });
});

describe('narrow card tiles', () => {
  it('shortens and tightens long Portuguese labels so they fit', () => {
    for (const label of ['Avg speed', 'Avg power', 'Subs', 'Elevation', 'Distance']) {
      const name = translate('pt', tileLabel(label)).toUpperCase();
      const fit = fitLabel(name, 9.5, 1.3, 72.7);
      expect(name.length * (0.66 * fit.size + fit.spacing)).toBeLessThanOrEqual(72.8);
      expect(fit.size).toBeGreaterThanOrEqual(8);
    }
  });
});

describe('empty logs', () => {
  it('have nothing to share without a number, a route or a photo', () => {
    expect(canShare({ stats: [] })).toBe(false);
    expect(canShare({ stats: [], photoId: 'p' })).toBe(true);
    expect(canShare({ stats })).toBe(true);
  });
});

describe('the whiteboard', () => {
  const round = (exerciseKey: string, reps: number[], weightKg = 0) => reps.map((n) => ({ exerciseKey, reps: n, weightKg }));
  const fran = groupSets([...round('thruster', [21, 15, 9], 43), ...round('pull_up', [21, 15, 9])]);

  it('writes each movement with its rep scheme and load', () => {
    expect(wodRows(fran, 'kg', 'en-GB', true).map((r) => [r.scheme, r.load])).toEqual([['21-15-9', '43 kg'], ['21-15-9', null]]);
    expect(wodRows(groupSets(round('deadlift', [5, 5, 5], 100)), 'kg', 'en-GB', true)[0]!.scheme).toBe('3 × 5');
    expect(wodRows(groupSets([...round('deadlift', [5], 100), ...round('deadlift', [3], 120)]), 'kg', 'en-GB', true)[0]!.load).toBe('100–120 kg');
    expect(wodRows(groupSets(round('push_up', [10, 9, 8, 7, 6, 5])), 'kg', 'en-GB', true)[0]!.scheme).toBe('45');
  });

  it('drops loads and volume with weights switched off', () => {
    const data: { stats: { label: string; value: string }[]; wod: { name: string; movements: typeof fran }; hideWeights?: boolean } = { stats: [{ label: 'Time', value: '4m 12s' }, { label: 'Volume', value: '1,935 kg' }], wod: { name: 'Fran', movements: fran } };
    expect(hasWeights(data)).toBe(true);
    const off = withWeights(data, false);
    expect(off.stats.map((s) => s.label)).toEqual(['Time']);
    expect(wodRows(off.wod.movements, 'kg', 'en-GB', !off.hideWeights)[0]!.load).toBeNull();
  });

  it('leads with the clock and rounds, not the volume', () => {
    const stats = [{ label: 'Time', value: '20m' }, { label: 'Sets', value: '6' }, { label: 'Volume', value: '1,935 kg' }, { label: 'Rounds', value: '5' }];
    const hero = heroOf({ typeKey: 'wod', title: 'Cindy', startedAt: '', stats, durationSec: 1200, wod: { name: 'Cindy', movements: fran } });
    expect([hero.label, hero.value, hero.unit]).toEqual(['Time', '20:00', '']);
    expect(heroOf({ typeKey: 'wod', title: 'Fran', startedAt: '', stats, durationSec: 252, wod: { name: 'Fran', movements: fran } }).value).toBe('4:12');
    expect(heroOf({ typeKey: 'hiit', title: 'HIIT', startedAt: '', stats, durationSec: 3725, wod: { name: null, movements: [] } }).value).toBe('1:02:05');
    expect(hero.rest.map((s) => s.label)).toEqual(['Rounds', 'Volume', 'Sets']);
  });

  it('is offered for WODs and circuits with more than a time to write', () => {
    expect(['wod', 'crossfit', 'hiit'].every(hasWodBoard)).toBe(true);
    expect(hasWodBoard('strength_training')).toBe(false);
    const time = [{ label: 'Time', value: '20m' }];
    expect(availableStickers({ stats: time, wod: { name: null, movements: [] } })).not.toContain('wod');
    expect(availableStickers({ stats: [...time, { label: 'Rounds', value: '5' }], wod: { name: null, movements: [] } })[0]).toBe('wod');
  });
});

describe('the record sticker', () => {
  it('splits a record name into what was done and how it is measured', () => {
    expect(recordName('Back squat est. 1RM')).toEqual({ subject: 'Back squat', measure: 'est. 1RM' });
    expect(recordName('Pull-up max reps')).toEqual({ subject: 'Pull-up', measure: 'max reps' });
    expect(recordName('Agachamento · 1RM estimado')).toEqual({ subject: 'Agachamento', measure: '1RM estimado' });
    expect(recordName('Longest run')).toEqual({ subject: 'Longest run', measure: null });
  });

  it('sets the number large beside its unit, and drops a load with weights off', () => {
    expect(recordFigure({ label: '', value: '142.5 kg', weight: true })).toEqual({ value: '142.5', unit: 'kg' });
    expect(recordFigure({ label: '', value: '21:05', weight: false })).toEqual({ value: '21:05', unit: '' });
    expect(recordFigure({ label: '', value: '142.5 kg', weight: true }, true)).toBeNull();
    expect(recordFigure({ label: '', value: '12 reps', weight: false }, true)).toEqual({ value: '12', unit: 'reps' });
  });

  it('is offered with a record and opens first only when no sheet or board leads', () => {
    const stats = [{ label: 'Time', value: '30m' }];
    const records = [{ label: 'Longest run', value: '10 km', weight: false }];
    expect(availableStickers({ stats })).not.toContain('record');
    expect(defaultSticker({ stats })).toBe('bold');
    expect(defaultSticker({ stats, records })).toBe('record');
    expect(defaultSticker({ stats, records, splits: [300] })).toBe('splits');
  });
});

describe('fight designs', () => {
  const time = { label: 'Time', value: '1h 00m' };

  it('offers BJJ only what the session logged', () => {
    const bare = { strip: [], belt: null, technique: '  ', competition: null };
    expect(availableStickers({ typeKey: 'bjj', stats: [time], bjj: bare }).filter((id) => ['tape', 'podium', 'belt', 'technique', 'rounds'].includes(id))).toEqual([]);
    const full = { strip: [{}], belt: {}, technique: 'Knee slice', competition: null };
    expect(availableStickers({ typeKey: 'bjj', stats: [time], bjj: full })).toEqual(expect.arrayContaining(['tape', 'belt', 'technique']));
    expect(defaultSticker({ typeKey: 'bjj', stats: [time], bjj: full })).toBe('tape');
    expect(defaultSticker({ typeKey: 'bjj', stats: [time], bjj: { ...bare, competition: {} } })).toBe('podium');
  });

  it('leads the other fight sports with their rounds', () => {
    const stats = [time, { label: 'Rounds', value: '8' }];
    expect(['judo', 'wrestling', 'karate', 'martial_arts'].every(hasRoundTally)).toBe(true);
    expect(hasRoundTally('bjj')).toBe(false);
    expect(heroOf({ typeKey: 'judo', title: 'Judo', startedAt: '', stats, durationSec: 3600 }).label).toBe('Rounds');
    expect(heroOf({ typeKey: 'judo', title: 'Judo', startedAt: '', stats: [time], durationSec: 3600 }).label).toBe('Time');
    expect(defaultSticker({ typeKey: 'karate', stats })).toBe('rounds');
    expect(availableStickers({ typeKey: 'hiit', stats })).not.toContain('rounds');
  });

  it('counts rounds off in fives, up to a sensible number', () => {
    expect(tallyGroups(12)).toEqual([5, 5, 2]);
    expect(tallyGroups(5)).toEqual([5]);
    expect(tallyGroups(0)).toEqual([]);
    expect(tallyGroups(41)).toEqual([]);
  });
});

describe('the name and sport sticker', () => {
  const time = { label: 'Time', value: '45m' };

  it('is offered for any logged activity, never a test result', () => {
    expect(availableStickers({ typeKey: 'yoga', stats: [time] })).toContain('sport');
    expect(availableStickers({ typeKey: 'running', stats })).toContain('sport');
    expect(availableStickers({ kind: 'assessment', typeKey: 'baseline', stats: [time] })).not.toContain('sport');
  });

  it('opens a session that only has its time, calories or not', () => {
    expect(defaultSticker({ typeKey: 'climbing', stats: [time] })).toBe('sport');
    expect(defaultSticker({ typeKey: 'tennis', stats: [time, { label: 'Calories', value: '300 kcal' }] })).toBe('sport');
    expect(defaultSticker({ typeKey: 'cycling', stats })).toBe('bold');
    expect(defaultSticker({ typeKey: 'climbing', stats: [time], records: [{ label: 'Longest session', value: '2h', weight: false }] })).toBe('record');
  });
});

describe('a ski day', () => {
  const stats = [{ label: 'Total vertical', value: '4,200 m' }, { label: 'Distance', value: '38.00 km' }, { label: 'Time', value: '5h 00m' }];

  it('leads with the vertical, the distance and time beside it', () => {
    const hero = heroOf({ typeKey: 'skiing', title: 'Skiing / snowboarding', startedAt: '', stats, durationSec: 18_000 });
    expect([hero.label, hero.value, hero.unit]).toEqual(['Total vertical', '4,200', 'm']);
    expect(hero.rest.map((s) => s.label)).toEqual(['Distance', 'Time']);
  });

  it('falls back to the distance when no vertical was logged', () => {
    expect(heroOf({ typeKey: 'skiing', title: 'Skiing / snowboarding', startedAt: '', stats: stats.slice(1), durationSec: 18_000 }).label).toBe('Distance');
  });
});

describe('brick sessions', () => {
  const brick = { stats: [{ label: 'Time', value: '1:05:00' }], legs: [{}, {}, {}] };
  it('offers the legs design and opens on it', () => {
    expect(availableStickers(brick)).toContain('legs');
    expect(defaultSticker(brick)).toBe('legs');
  });
  it('still opens on the legs when a leg unlocked a trophy', () => {
    const won = { ...brick, trophies: [{ key: 'k', title: 'T', description: '', category: '', icon: '' }] };
    expect(defaultSticker(won)).toBe('legs');
  });
  it('does not offer it to a single session', () => {
    expect(availableStickers({ stats: brick.stats })).not.toContain('legs');
  });
});

describe('a logged week', () => {
  const leg = { typeKey: 'running', distance: null, time: '50:00' };
  const week = { stats: [{ label: 'Time', value: '4:10:00' }, { label: 'Sessions', value: '5' }], legs: [leg, leg, leg, leg, leg], group: 'week' as const };
  it('opens on the list of sessions', () => {
    expect(defaultSticker(week)).toBe('legs');
  });
  it('leads with the total time, not the session count', () => {
    expect(heroOf({ typeKey: 'running', title: 'My week', startedAt: '2026-12-11T09:00:00Z', durationSec: 15000, ...week }).label).toBe('Time');
  });
});
