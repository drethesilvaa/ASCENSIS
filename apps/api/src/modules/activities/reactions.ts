/** The reactions a friend can give a session. The first one is plain kudos. */
export const REACTION_EMOJI = ['👏', '🔥', '💪', '❤️', '🙌', '😮'] as const;
export type ReactionEmoji = (typeof REACTION_EMOJI)[number];

export interface ReactionSummary {
  total: number;
  /** Emoji by count, most used first. */
  counts: { emoji: string; count: number }[];
  /** The viewer's own reaction, if any. */
  mine: string | null;
}

/** Fold reaction rows into per-session summaries for one viewer. */
export function summariseReactions(rows: readonly { activityId: string; userId: string; emoji: string }[], viewerId: string): Map<string, ReactionSummary> {
  const out = new Map<string, ReactionSummary>();
  for (const row of rows) {
    const summary = out.get(row.activityId) ?? { total: 0, counts: [], mine: null };
    summary.total += 1;
    const entry = summary.counts.find((c) => c.emoji === row.emoji);
    if (entry) entry.count += 1;
    else summary.counts.push({ emoji: row.emoji, count: 1 });
    if (row.userId === viewerId) summary.mine = row.emoji;
    out.set(row.activityId, summary);
  }
  for (const summary of out.values()) summary.counts.sort((a, b) => b.count - a.count);
  return out;
}

export const EMPTY_REACTIONS: ReactionSummary = { total: 0, counts: [], mine: null };
