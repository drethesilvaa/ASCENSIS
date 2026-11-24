import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GUILD_GOALS,
  DEFAULT_QUESTS,
  GUILD_FRAMES,
  GUILD_LEAGUES,
  guildMemberCap,
  guildStreakNeeded,
  guildUnlocks,
  guildWeekScore,
  isAllowedGuildChat,
  leagueMoves,
  leagueOutcome,
  scaledGuildTarget,
} from '../src/index.js';

describe('guild goals', () => {
  it('scale with the guild, from a floor of three members', () => {
    expect(scaledGuildTarget(40, 10)).toBe(40);
    expect(scaledGuildTarget(40, 20)).toBe(80);
    expect(scaledGuildTarget(40, 1)).toBe(12);
    expect(scaledGuildTarget(40, 3)).toBe(12);
    expect(scaledGuildTarget(150, 7)).toBe(105);
    expect(scaledGuildTarget(1, 1)).toBe(1);
  });

  it('defaults are real guild quests', () => {
    const guildKeys = DEFAULT_QUESTS.filter((q) => q.category === 'guild').map((q) => q.key);
    for (const key of DEFAULT_GUILD_GOALS) expect(guildKeys).toContain(key);
    expect(guildKeys.length).toBeGreaterThanOrEqual(4);
  });
});

describe('guild size and streak', () => {
  it('grows the member cap with level up to fifty', () => {
    expect(guildMemberCap(1)).toBe(25);
    expect(guildMemberCap(2)).toBe(30);
    expect(guildMemberCap(6)).toBe(50);
    expect(guildMemberCap(40)).toBe(50);
  });

  it('needs 60% of members to keep the streak', () => {
    expect(guildStreakNeeded(10)).toBe(6);
    expect(guildStreakNeeded(3)).toBe(2);
    expect(guildStreakNeeded(1)).toBe(1);
  });
});

describe('guild leagues', () => {
  it('scores XP per member, with a minimum divisor', () => {
    expect(guildWeekScore(1000, 10)).toBe(100);
    expect(guildWeekScore(1000, 2)).toBe(200); // divided by five, not two
    expect(guildWeekScore(-5, 10)).toBe(0);
  });

  it('moves the top and bottom fifth, and nobody in tiny tiers', () => {
    expect(leagueMoves(2)).toEqual({ promote: 0, relegate: 0 });
    expect(leagueMoves(3)).toEqual({ promote: 1, relegate: 0 });
    expect(leagueMoves(10)).toEqual({ promote: 2, relegate: 2 });
  });

  it('never promotes past the top tier or relegates below the first', () => {
    const top = GUILD_LEAGUES.length;
    expect(leagueOutcome(1, 10, top, 500)).toBe('stayed');
    expect(leagueOutcome(1, 10, 1, 500)).toBe('promoted');
    expect(leagueOutcome(10, 10, 1, 5)).toBe('stayed');
    expect(leagueOutcome(10, 10, 2, 5)).toBe('relegated');
    expect(leagueOutcome(1, 1, 3, 0)).toBe('relegated'); // a silent week drops a tier
    expect(leagueOutcome(1, 1, 1, 0)).toBe('stayed');
  });
});

describe('guild unlocks', () => {
  it('starts with the plain frame and lists what comes next in level order', () => {
    expect(GUILD_FRAMES[0]).toMatchObject({ key: 'plain', level: 1 });
    const unlocks = guildUnlocks();
    expect(unlocks.length).toBeGreaterThan(3);
    expect(unlocks.map((u) => u.level)).toEqual([...unlocks.map((u) => u.level)].sort((a, b) => a - b));
  });
});

describe('guild chat links', () => {
  it('accepts https links to known group chats only', () => {
    expect(isAllowedGuildChat('https://chat.whatsapp.com/AbC123')).toBe(true);
    expect(isAllowedGuildChat('https://discord.gg/xyz')).toBe(true);
    expect(isAllowedGuildChat('https://t.me/joinchat/abc')).toBe(true);
    expect(isAllowedGuildChat('http://discord.gg/xyz')).toBe(false);
    expect(isAllowedGuildChat('https://discord.gg.evil.com/x')).toBe(false);
    expect(isAllowedGuildChat('https://user@discord.gg/x')).toBe(false);
    expect(isAllowedGuildChat('javascript:alert(1)')).toBe(false);
    expect(isAllowedGuildChat('https://example.com')).toBe(false);
  });
});
