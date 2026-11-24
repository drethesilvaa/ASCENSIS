import type { IconName } from '@/components/ui/Icon';
import type { CompetitionResult, CompetitionResultType, Milestone } from '@/api/types';

export type MilestoneKind = 'belt' | 'competition' | 'certification';

export const KINDS: { key: MilestoneKind; title: string; body: string; icon: IconName }[] = [
  { key: 'belt', title: 'Belt or stripe', body: 'A promotion in jiu-jitsu, judo or karate', icon: 'crest' },
  { key: 'competition', title: 'Competition result', body: 'A race, tournament or meet', icon: 'trophy' },
  { key: 'certification', title: 'Certification', body: 'A course, licence or coaching level', icon: 'book' },
];

export const kindMeta = (kind: string) => KINDS.find((k) => k.key === kind) ?? KINDS[1]!;

export const RESULT_TYPES: { key: CompetitionResultType; label: string; placeholder?: string }[] = [
  { key: 'medal', label: 'Medal' },
  { key: 'place', label: 'Place', placeholder: '3' },
  { key: 'time', label: 'Time', placeholder: '1:42:10' },
  { key: 'finished', label: 'Finished' },
  { key: 'other', label: 'Other', placeholder: 'Quarter-final' },
];

export const MEDALS = [
  { key: 'gold', label: 'Gold', color: '#D4AF37' },
  { key: 'silver', label: 'Silver', color: '#C0C0C0' },
  { key: 'bronze', label: 'Bronze', color: '#CD7F32' },
] as const;

const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};

/** "Gold", "3rd place", "1:42:10", "Finished". */
export function formatResult(result: CompetitionResult | undefined): string | null {
  if (!result) return null;
  const value = result.value?.trim();
  switch (result.type) {
    case 'medal': return MEDALS.find((m) => m.key === value)?.label ?? value ?? 'Medal';
    case 'place': return value && /^\d+$/.test(value) ? `${ordinal(Number(value))} place` : value ? `${value} place` : null;
    case 'time': return value || null;
    case 'finished': return 'Finished';
    default: return value || null;
  }
}

/** Whether a result has what it needs to be saved. */
export const resultComplete = (r: CompetitionResult) => r.type === 'finished' || !!r.value?.trim();

/** The label stored on a competition milestone: "Lisbon Open · Gold". */
export function competitionLabel(event: string, result: CompetitionResult): string {
  const res = formatResult(result);
  return [event.trim(), res].filter(Boolean).join(' · ').slice(0, 120);
}

export const slug = (text: string) => text.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60) || 'milestone';

export const isVerified = (m: Pick<Milestone, 'verification'>) => m.verification === 'verified';
export const isFlagged = (m: Pick<Milestone, 'data'>) => !!m.data?.issues?.some((i) => i.severity === 'flag');

/** Today as YYYY-MM-DD in local time. */
export function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** An ISO instant to the local YYYY-MM-DD the date picker uses. */
export function dateKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Local noon on the day, so a date never slips a day across time zones. */
export const dayToIso = (day: string) => new Date(`${day}T12:00:00`).toISOString();

export const validDay = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= todayKey();
