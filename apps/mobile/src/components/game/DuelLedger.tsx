import { getAssessmentType } from '@ascensis/engine';
import { View } from 'react-native';
import type { DuelAttempt, RivalryDetail } from '@/api/types';
import { RIVAL_COLORS } from '@/components/game/Rivalry';
import { SessionCard, SessionSection } from '@/components/session/SessionKit';
import { Row, T } from '@/components/ui';
import { formatAssessmentValue, formatDate, formatTime } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { useUnits } from '@/lib/units';
import { colors, space } from '@/theme';

/**
 * A test duel's ledger: what each side recorded, what counted and why not,
 * and the result that would catch the rival. The server decides whose
 * attempts are listed.
 */
export function DuelLedger({ r, rivalName }: { r: RivalryDetail; rivalName: string }) {
  const { t } = useT();
  const units = useUnits();
  // An API from before the ledger sends no list.
  if (!r.attempts) return null;
  const show = (value: number) => formatAssessmentValue(value, r.attempts?.[0]?.unit ?? unitOf(r), units);
  const draw = r.target?.draw ?? null;
  const lead = r.target?.lead ?? null;
  const target = draw !== null && lead !== null && draw !== lead
    ? t('a.duel.target', { draw: show(draw), lead: show(lead) })
    : lead !== null
      ? t('a.duel.targetLead', { lead: show(lead) })
      : draw !== null
        ? t('a.duel.targetDraw', { draw: show(draw) })
        : null;
  return (
    <SessionSection label={t('a.duel.ledger')}>
      <SessionCard>
        {target ? <T variant="bodyStrong" color={colors.gold} style={{ marginBottom: space.sm }}>{target}</T> : null}
        {r.attempts.length === 0 ? <T variant="small">{t('a.duel.none')}</T> : r.attempts.map((a, i) => <Attempt key={i} a={a} who={a.mine ? t('a.duel.you') : rivalName} units={units} />)}
        {r.rivalAttemptsVisible ? <T variant="tiny" style={{ marginTop: space.sm }}>{t('a.duel.scale')}</T> : <T variant="tiny" style={{ marginTop: space.sm }}>{t('a.duel.hidden', { name: rivalName })}</T>}
      </SessionCard>
    </SessionSection>
  );
}

/** The unit of the duel's test, for a target shown before any attempt is listed. */
const unitOf = (r: RivalryDetail) => getAssessmentType(r.testKey ?? '')?.unit ?? '';

function Attempt({ a, who, units }: { a: DuelAttempt; who: string; units: ReturnType<typeof useUnits> }) {
  const { t } = useT();
  return (
    <View style={{ paddingVertical: 6 }}>
      <Row gap={space.sm}>
        <T variant="small" color={a.mine ? RIVAL_COLORS.me : RIVAL_COLORS.rival} numberOfLines={1} style={{ width: 72 }}>{who}</T>
        <T variant="bodyStrong" style={{ flex: 1 }}>{formatAssessmentValue(a.value, a.unit, units)}</T>
        <T variant="small" color={a.points === null ? colors.textFaint : colors.text}>{a.points === null ? t('a.duel.notCounted') : t('a.duel.pts', { points: a.points })}</T>
      </Row>
      <T variant="tiny" color={colors.textMuted}>{`${formatDate(a.measuredAt, false)} · ${formatTime(a.measuredAt)}${a.reason ? ` · ${t(`a.duel.why.${a.reason}`)}` : ''}`}</T>
    </View>
  );
}
