import type { Milestone } from '@/api/types';
import { Pill } from '@/components/ui';
import { isFlagged, isVerified } from '@/lib/milestones';
import { colors } from '@/theme';

/** Verified, under review (breaks a federation minimum) or self-reported. */
export function MilestoneStatus({ m }: { m: Pick<Milestone, 'verification' | 'data'> }) {
  if (isVerified(m)) return <Pill label="Verified" color={colors.success} icon="check" />;
  if (isFlagged(m)) return <Pill label="Under review" color={colors.warning} icon="warning" />;
  return <Pill label="Self-reported" />;
}
