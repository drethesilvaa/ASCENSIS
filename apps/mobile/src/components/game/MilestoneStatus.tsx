import type { Milestone } from '@/api/types';
import { Pill } from '@/components/ui';
import { isFlagged, isVerified } from '@/lib/milestones';
import { colors } from '@/theme';

/** Verified, rejected by staff, under review (breaks a federation minimum) or self-reported. */
export function MilestoneStatus({ m }: { m: Pick<Milestone, 'verification' | 'data'> }) {
  if (isVerified(m)) return <Pill label="Verified" color={colors.success} icon="check" />;
  if (m.verification === 'rejected') return <Pill label="Rejected" color={colors.danger} icon="warning" />;
  if (isFlagged(m)) return <Pill label="Under review" color={colors.warning} icon="warning" />;
  return <Pill label="Self-reported" />;
}
