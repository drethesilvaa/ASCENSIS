import type { ContentKind, ContentRow } from '@/api/staff';

/**
 * Form description of each kind of world content, matching the server's
 * schemas in content.controller.ts. Nested values (objectives, palettes…)
 * are edited as JSON; the server validates them and the quest guardrails.
 */
export type FieldSpec =
  | { name: string; label: string; type: 'text' | 'multiline'; optional?: boolean; hint?: string }
  | { name: string; label: string; type: 'number'; hint?: string }
  | { name: string; label: string; type: 'bool'; hint?: string }
  | { name: string; label: string; type: 'enum'; options: string[] }
  | { name: string; label: string; type: 'json'; optional?: boolean; hint?: string; example: unknown };

const order: FieldSpec = { name: 'order', label: 'Order', type: 'number', hint: 'Lower numbers are listed first.' };
const active: FieldSpec = { name: 'active', label: 'Active', type: 'bool', hint: 'Inactive content is hidden from athletes but kept for history.' };
const palette: FieldSpec = { name: 'palette', label: 'Palette', type: 'json', example: { primary: '#C9A227', secondary: '#1E2A3A' } };

export const CONTENT_KINDS: { kind: ContentKind; label: string; singular: string; listKey: string; title: (row: ContentRow) => string; detail: (row: ContentRow) => string; fields: FieldSpec[] }[] = [
  {
    kind: 'quests', label: 'Quests', singular: 'quest', listKey: 'quests',
    title: (r) => String(r.title ?? r.key),
    detail: (r) => `${r.category} · ${(r.reward as { xp?: number } | undefined)?.xp ?? 0} XP · ${r.key}`,
    fields: [
      { name: 'category', label: 'Category', type: 'enum', options: ['daily', 'weekly', 'monthly', 'milestone', 'event', 'friends', 'guild', 'community'] },
      { name: 'title', label: 'Title', type: 'text' },
      { name: 'description', label: 'Description', type: 'multiline' },
      { name: 'lore', label: 'Lore (optional)', type: 'multiline', optional: true },
      { name: 'objective', label: 'Objective', type: 'json', hint: 'Kinds: activity_count, activity_minutes, distance_km, active_days, rest_days, habit_days, sleep_regularity, assessment_completed, personal_record, step_days.', example: { kind: 'active_days', target: 3 } },
      { name: 'reward', label: 'Reward', type: 'json', hint: 'xp from 0 to 1000, and an optional achievementKey.', example: { xp: 100 } },
      { name: 'minLevel', label: 'Minimum level', type: 'number' },
      { name: 'disciplineKey', label: 'Discipline key (optional)', type: 'text', optional: true },
      { name: 'rediscoveryOnly', label: 'Rediscovery only', type: 'bool', hint: 'Only offered to athletes returning after a break.' },
      { name: 'startsOn', label: 'Starts on (optional, YYYY-MM-DD)', type: 'text', optional: true },
      { name: 'endsOn', label: 'Ends on (optional, YYYY-MM-DD)', type: 'text', optional: true },
      active,
    ],
  },
  {
    kind: 'lore', label: 'Lore', singular: 'lore entry', listKey: 'lore',
    title: (r) => String(r.title ?? r.key),
    detail: (r) => `${r.kind} · order ${r.order} · ${r.key}`,
    fields: [
      { name: 'kind', label: 'Kind', type: 'enum', options: ['chapter', 'codex', 'character', 'event'] },
      { name: 'title', label: 'Title', type: 'text' },
      { name: 'subtitle', label: 'Subtitle (optional)', type: 'text', optional: true },
      { name: 'body', label: 'Body', type: 'multiline' },
      order,
      { name: 'unlock', label: 'Unlock conditions (optional)', type: 'json', optional: true, hint: 'Any of minLevel, minRankTier (1–10), minEvolutionStage (0–3). Leave empty to make it always readable.', example: { minLevel: 5 } },
      active,
    ],
  },
  {
    kind: 'heroes', label: 'Heroes', singular: 'hero', listKey: 'heroes',
    title: (r) => String(r.name ?? r.key),
    detail: (r) => `${r.epithet} · ${r.key}`,
    fields: [
      { name: 'name', label: 'Name', type: 'text' },
      { name: 'epithet', label: 'Epithet', type: 'text' },
      { name: 'archetype', label: 'Archetype', type: 'text' },
      { name: 'raceKey', label: 'Race key', type: 'text' },
      { name: 'classKey', label: 'Class key', type: 'text' },
      { name: 'rankKey', label: 'Rank key', type: 'text' },
      { name: 'lore', label: 'Lore', type: 'multiline' },
      { name: 'quote', label: 'Quote', type: 'multiline' },
      { name: 'attributes', label: 'Attributes', type: 'json', hint: 'Core attribute key to a benchmark score from 0 to 100.', example: { strength: 80, endurance: 70 } },
      { name: 'disciplineKey', label: 'Discipline key (optional)', type: 'text', optional: true },
      palette,
      { name: 'art', label: 'Art asset ids (optional)', type: 'json', optional: true, example: { portrait: 'hero_portrait_id' } },
      order,
      active,
    ],
  },
  {
    kind: 'universes', label: 'Realms', singular: 'realm', listKey: 'universes',
    title: (r) => String(r.name ?? r.key),
    detail: (r) => `${r.tagline} · ${r.key}`,
    fields: [
      { name: 'name', label: 'Name', type: 'text' },
      { name: 'tagline', label: 'Tagline', type: 'text' },
      { name: 'description', label: 'Description', type: 'multiline' },
      { name: 'disciplineKeys', label: 'Discipline keys (optional)', type: 'json', optional: true, hint: 'A list of discipline keys. Leave empty for every discipline.', example: ['running', 'cycling'] },
      { name: 'defaultMetric', label: 'Default leaderboard metric', type: 'text' },
      palette,
      order,
      active,
    ],
  },
];

export const contentKind = (kind: string | undefined) => CONTENT_KINDS.find((k) => k.kind === kind);

function formatJson(value: unknown): string {
  try {
    const formatted = JSON.stringify(value, null, 2);
    return formatted === undefined ? '' : formatted;
  } catch {
    return '';
  }
}

/** Form state is all strings and booleans; this turns a stored row into it. */
export function toForm(fields: FieldSpec[], row: ContentRow | undefined): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  for (const f of fields) {
    const v = row?.[f.name];
    if (f.type === 'bool') out[f.name] = v === undefined ? f.name === 'active' : Boolean(v);
    else if (f.type === 'json') out[f.name] = v === undefined || v === null ? (row || f.optional ? '' : formatJson(f.example)) : formatJson(v);
    else if (f.type === 'number') out[f.name] = v === undefined || v === null ? (f.name === 'minLevel' ? '1' : '0') : String(v);
    else if (f.type === 'enum') out[f.name] = typeof v === 'string' ? v : f.options[0]!;
    else out[f.name] = typeof v === 'string' ? v : '';
  }
  return out;
}

/** The request body, or the first field that cannot be read. */
export function toBody(fields: FieldSpec[], form: Record<string, string | boolean>): { body: Record<string, unknown> } | { error: string; field: string } {
  const body: Record<string, unknown> = {};
  for (const f of fields) {
    const v = form[f.name];
    if (f.type === 'bool') body[f.name] = Boolean(v);
    else if (f.type === 'number') {
      const n = Number(v);
      if (String(v).trim() === '' || !Number.isFinite(n)) return { error: `${f.label} must be a number.`, field: f.name };
      body[f.name] = n;
    } else if (f.type === 'json') {
      const text = String(v).trim();
      if (!text) { if (f.optional) { body[f.name] = null; continue; } return { error: `${f.label} is required.`, field: f.name }; }
      try { body[f.name] = JSON.parse(text); } catch { return { error: `${f.label} is not valid JSON.`, field: f.name }; }
    } else if (f.type === 'enum') body[f.name] = v;
    else {
      const text = String(v).trim();
      body[f.name] = !text && f.optional ? null : text;
    }
  }
  return { body };
}
