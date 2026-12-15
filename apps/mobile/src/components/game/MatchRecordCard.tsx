import { matchScoreUnit, type MatchResult } from '@ascensis/engine';
import { View } from 'react-native';
import { useMatchRecord } from '@/api/disciplines';
import { Card, Row, Section, T } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { colors, space } from '@/theme';

const TONE: Record<MatchResult, string> = { win: colors.success, draw: colors.gold, loss: colors.danger };
const LETTER: Record<MatchResult, string> = { win: 'W', draw: 'D', loss: 'L' };

/** The athlete's record in a match sport, from the results they added to their sessions. */
export function MatchRecordCard({ discipline }: { discipline: string }) {
  const { t } = useT();
  const query = useMatchRecord(discipline);
  const r = query.data?.record;
  if (!r) return null;
  const unit = matchScoreUnit(discipline);
  return (
    <Section title={t('a.match.recordTitle')} style={{ marginTop: space.md }}>
      <Card>
        {r.played === 0 ? (
          <T variant="small" color={colors.textMuted}>{t('a.match.recordEmpty', { count: r.withoutResult })}</T>
        ) : (
          <>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
              <View>
                <T variant="numberSmall" color={colors.text}>{`${r.wins} – ${r.draws} – ${r.losses}`}</T>
                <T variant="tiny" color={colors.textMuted}>{t('a.match.recordLegend', { played: r.played })}</T>
              </View>
              {r.winRate !== null ? <T variant="heading" color={colors.gold}>{`${Math.round(r.winRate * 100)}%`}</T> : null}
            </Row>
            <View style={{ marginTop: space.md }} accessible accessibilityLabel={`${t('a.match.formLabel')}: ${r.form.map((x) => t(`a.match.${x}`)).join(', ')}`}>
            <Row gap={6}>
              {r.form.map((result, i) => (
                <View key={i} style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: `${TONE[result]}33`, borderWidth: 1, borderColor: TONE[result] }}>
                  <T variant="tiny" color={TONE[result]}>{LETTER[result]}</T>
                </View>
              ))}
              {r.streak && r.streak.length >= 2 ? <T variant="small" color={colors.textMuted} style={{ marginLeft: space.sm }}>{t(`a.match.streak.${r.streak.result}`, { count: r.streak.length })}</T> : null}
            </Row>
            </View>
            {r.scored.matches > 0 ? (
              <T variant="small" color={colors.textMuted} style={{ marginTop: space.md }}>{t(`a.match.totals.${unit}`, { for: r.scored.for, against: r.scored.against, matches: r.scored.matches })}</T>
            ) : null}
            {r.withoutResult > 0 ? <T variant="tiny" color={colors.textFaint} style={{ marginTop: space.sm }}>{t('a.match.recordMissing', { count: r.withoutResult })}</T> : null}
          </>
        )}
      </Card>
    </Section>
  );
}
