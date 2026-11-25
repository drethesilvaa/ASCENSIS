import { describe, expect, it } from 'vitest';
import { bjjSchema } from '../activities/activities.schemas.js';
import { togetherCounts } from './bjj.controller.js';

const ME = '00000000-0000-4000-8000-000000000001';
const RUI = '00000000-0000-4000-8000-000000000002';

describe('togetherCounts', () => {
  it('counts each shared day once and never adds a roll both logged twice', () => {
    const mine = [
      { localDate: '2026-11-01', metrics: { bjj: { rolls: [{ partnerUserId: RUI }, { partnerUserId: RUI }, { partnerName: 'Ana' }] } } },
      { localDate: '2026-11-08', metrics: { bjj: { rolls: [{ partnerName: 'Ana' }] } } },
    ];
    const theirs = [{ localDate: '2026-11-01', metrics: { bjj: { rolls: [{ partnerUserId: ME }] } } }, { localDate: '2026-11-15', metrics: { bjj: { rolls: [{ partnerUserId: ME }] } } }];
    expect(togetherCounts(mine, theirs, ME, RUI, ['2026-11-20'])).toEqual({ sessions: 3, rolls: 3, since: '2026-11-01', last: '2026-11-20' });
  });
  it('is empty without shared sessions', () => {
    expect(togetherCounts([], [], ME, RUI, [])).toEqual({ sessions: 0, rolls: 0, since: null, last: null });
  });
});

describe('bjjSchema', () => {
  it('drops a belt sent by the client: the server writes it', () => {
    const parsed = bjjSchema.parse({ gi: 'nogi', rolls: [{ partnerName: 'Rui', subs: ['armbar'] }], belt: { stepKey: 'black', stripes: 6 } });
    expect(parsed).toEqual({ gi: 'nogi', rolls: [{ partnerName: 'Rui', subs: ['armbar'] }] });
  });
  it('limits rolls per session', () => {
    expect(bjjSchema.safeParse({ rolls: Array.from({ length: 31 }, () => ({})) }).success).toBe(false);
  });
});
