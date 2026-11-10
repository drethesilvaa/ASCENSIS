import { guildLevel, SOCIAL_REWARDS } from './social-sync.js';

describe('guild progression', () => {
  it('levels on a square-root curve', () => {
    expect(guildLevel(0)).toBe(1);
    expect(guildLevel(SOCIAL_REWARDS.guildLevelBase - 1)).toBe(1);
    expect(guildLevel(SOCIAL_REWARDS.guildLevelBase)).toBe(2);
    expect(guildLevel(SOCIAL_REWARDS.guildLevelBase * 4)).toBe(3);
    expect(guildLevel(-50)).toBe(1);
  });

  it('pays a winner more than a participant, and both something', () => {
    expect(SOCIAL_REWARDS.rivalryWin).toBeGreaterThan(SOCIAL_REWARDS.rivalryDraw);
    expect(SOCIAL_REWARDS.rivalryDraw).toBeGreaterThan(SOCIAL_REWARDS.rivalryParticipation);
    expect(SOCIAL_REWARDS.rivalryParticipation).toBeGreaterThan(0);
  });
});
