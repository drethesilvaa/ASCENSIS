import { formatSetScores, hasMatch, type MatchDetails, type MatchResult } from '@ascensis/engine';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useSetMatch } from '@/api/match';
import type { ActivityDetail } from '@/api/types';
import { SessionCard, SessionSection } from '@/components/session/SessionKit';
import { Button, Notice, Row, T } from '@/components/ui';
import { saved } from '@/lib/cycleHaptics';
import { useT } from '@/lib/i18n';
import { MatchFields, matchFromDraft } from './MatchFields';
import { colors, space } from '@/theme';

/** Team and racket sports: how the match went. A watch records the time and heart rate; the result is added here. */
export function matchCardApplies(a: ActivityDetail): boolean {
  return hasMatch(a.typeKey) && a.status !== 'rejected';
}

const RESULT_TONE: Record<MatchResult, string> = { win: colors.success, draw: colors.gold, loss: colors.danger };

export function MatchCard({ activity: a, onSaved }: { activity: ActivityDetail; onSaved: () => void }) {
  const { t } = useT();
  const match = a.metrics?.match ?? null;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<MatchDetails>(match ?? {});
  const save = useSetMatch(a.id);

  const submit = (value: MatchDetails | null) =>
    save.mutate(value, { onSuccess: () => { saved(); setEditing(false); onSaved(); } });

  if (!editing && !match) {
    return (
      <SessionSection label={t('a.match.title').toUpperCase()}>
        <SessionCard>
          <T variant="small" color={colors.textMuted}>{t('a.match.prompt')}</T>
          <Button label={t('a.match.add')} icon="plus" variant="secondary" small onPress={() => setEditing(true)} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
        </SessionCard>
      </SessionSection>
    );
  }

  if (!editing && match) {
    const score = match.scoreFor != null && match.scoreAgainst != null ? `${match.scoreFor} – ${match.scoreAgainst}` : null;
    return (
      <SessionSection label={t('a.match.title').toUpperCase()}>
        <SessionCard>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              {match.result ? <T variant="heading" color={RESULT_TONE[match.result]}>{t(`a.match.${match.result}`)}</T> : null}
              {match.sets?.length ? <T variant="small" color={colors.text}>{formatSetScores(match.sets)}</T> : null}
              {match.opponent ? <T variant="small" color={colors.textMuted}>{t('a.match.vs', { name: match.opponent })}</T> : null}
            </View>
            {score ? <T variant="numberSmall" color={colors.text}>{score}</T> : null}
          </Row>
          <Button label={t('a.match.edit')} variant="ghost" small onPress={() => setEditing(true)} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
        </SessionCard>
      </SessionSection>
    );
  }

  return (
    <SessionSection label={t('a.match.title').toUpperCase()}>
      <SessionCard>
        <MatchFields typeKey={a.typeKey} value={draft} onChange={setDraft} />
        {save.error ? <Notice tone="danger">{errorMessage(save.error)}</Notice> : null}
        <Row gap={space.sm} style={{ marginTop: space.md, flexWrap: 'wrap' }}>
          <Button label={t('a.common.save')} small loading={save.isPending} onPress={() => submit(matchFromDraft(draft))} />
          <Button label={t('a.common.cancel')} variant="ghost" small onPress={() => setEditing(false)} />
          {match ? <Button label={t('a.match.clear')} variant="ghost" small onPress={() => submit(null)} /> : null}
        </Row>
      </SessionCard>
    </SessionSection>
  );
}
