import { describe, expect, it } from 'vitest';
import { DEFAULT_ACHIEVEMENTS, PRACTICE_ACHIEVEMENTS, conditionMet, conditionProgress, newlyUnlocked, noLongerEarned } from '../src/content/achievements.js';
import { PT } from '../src/i18n/pt.js';
import { PRACTICE_TIERS, SPORT_FAMILIES, sportFamilyOf } from '../src/config/sportFamilies.js';
import { ACTIVITY_TYPES } from '../src/config/activities.js';

const base = { activitiesLogged: 0, activeWeeks: 0, level: 1, rankTier: 1, evolutionStage: 0, standardizedAssessments: 0, personalRecords: 0, questsCompleted: 0, disciplinesPractised: 0, maxDisciplineMasteryHours: 0, establishedAttributes: 0, rediscoveryStarted: false, guildMember: false, rivalriesCompleted: 0, rivalriesWon: 0, challengesCompleted: 0 };

describe('practice ladder', () => {
  it('has four unique trophies per family', () => {
    expect(PRACTICE_ACHIEVEMENTS).toHaveLength(SPORT_FAMILIES.length * PRACTICE_TIERS.length);
    expect(new Set(DEFAULT_ACHIEVEMENTS.map((a) => a.key)).size).toBe(DEFAULT_ACHIEVEMENTS.length);
  });
  it('maps only real activity types, each to one family', () => {
    const types = new Set(ACTIVITY_TYPES.map((t) => t.key));
    for (const f of SPORT_FAMILIES) for (const t of f.typeKeys) expect(types.has(t)).toBe(true);
    expect(sportFamilyOf('yoga')).toBe('mobility_yoga');
    expect(sportFamilyOf('sleep')).toBeUndefined();
  });
  it('unlocks by days, shows progress and is taken back when the days go', () => {
    const f = { ...base, sportDays: { running: 50 } };
    expect(newlyUnlocked(PRACTICE_ACHIEVEMENTS, f, new Set()).filter((k) => k.startsWith('practice_running_'))).toEqual(['practice_running_1', 'practice_running_2']);
    expect(conditionMet({ kind: 'sport_days', sport: 'running', days: 150 }, f)).toBe(false);
    expect(conditionProgress({ kind: 'sport_days', sport: 'running', days: 150 }, f)).toEqual({ current: 50, target: 150 });
    expect(noLongerEarned(PRACTICE_ACHIEVEMENTS, { ...base, sportDays: { running: 9 } }, new Set(['practice_running_1']))).toEqual(['practice_running_1']);
  });
  it('is translated to pt-PT', () => {
    for (const a of PRACTICE_ACHIEVEMENTS) {
      expect(PT[a.title]).toBeTruthy();
      expect(PT[a.description]).toBeTruthy();
    }
  });
});
