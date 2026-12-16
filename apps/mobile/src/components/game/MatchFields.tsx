import { formatSetScores, matchCanDraw, matchScoreUnit, parseSetScores, resultFromScore, setsWon, type MatchDetails, type MatchResult } from '@ascensis/engine';
import { useState } from 'react';
import { View } from 'react-native';
import { Field, NumberField, Row, Segmented } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { space } from '@/theme';

/** The match inputs: result, both scores, opponent. A full score decides the result, so the two never disagree. */
export function MatchFields({ typeKey, value, onChange }: { typeKey: string; value: MatchDetails; onChange: (v: MatchDetails) => void }) {
  const { t } = useT();
  const unit = matchScoreUnit(typeKey);
  const [setsText, setSetsText] = useState(() => formatSetScores(value.sets ?? [], ', '));
  const typeSets = (text: string) => {
    setSetsText(text);
    const sets = parseSetScores(text);
    // Half-typed text leaves the match as it was.
    if (!sets) return;
    const [won, lost] = setsWon(sets);
    onChange(withScore({ sets, ...(won !== lost ? { scoreFor: won, scoreAgainst: lost } : {}) }));
  };
  const options: { value: MatchResult; label: string }[] = [
    { value: 'win', label: t('a.match.win') },
    ...(matchCanDraw(typeKey) ? [{ value: 'draw' as const, label: t('a.match.draw') }] : []),
    { value: 'loss', label: t('a.match.loss') },
  ];
  const withScore = (patch: Partial<MatchDetails>): MatchDetails => {
    const next = { ...value, ...patch };
    return next.scoreFor != null && next.scoreAgainst != null ? { ...next, result: resultFromScore(next.scoreFor, next.scoreAgainst) } : next;
  };
  return (
    <View style={{ gap: space.md }}>
      <Segmented options={options} value={(value.result ?? '') as MatchResult} onChange={(v) => onChange(withScore({ result: v }))} />
      <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}><NumberField label={t('a.match.for')} value={value.scoreFor ?? null} onChange={(v) => onChange(withScore({ scoreFor: v }))} decimals={false} hint={t(`a.match.unit.${unit}`)} /></View>
        <View style={{ flex: 1 }}><NumberField label={t('a.match.against')} value={value.scoreAgainst ?? null} onChange={(v) => onChange(withScore({ scoreAgainst: v }))} decimals={false} /></View>
      </Row>
      {unit === 'sets' ? (
        <Field label={t('a.match.sets')} value={setsText} onChangeText={typeSets} hint={t('a.match.setsHint')} error={parseSetScores(setsText) ? undefined : t('a.match.setsError')} placeholder="6-4, 3-6, 7-5" />
      ) : null}
      <Field label={t('a.match.opponent')} value={value.opponent ?? ''} onChangeText={(v) => onChange({ ...value, opponent: v })} maxLength={40} placeholder={t('a.match.opponentPlaceholder')} />
    </View>
  );
}

/** What a form sends: the draft as a clean match, or null when nothing is filled in. */
export function matchFromDraft(draft: MatchDetails | null | undefined): MatchDetails | null {
  if (!draft) return null;
  const both = draft.scoreFor != null && draft.scoreAgainst != null;
  const opponent = draft.opponent?.trim() || null;
  const result = both ? resultFromScore(draft.scoreFor!, draft.scoreAgainst!) : draft.result ?? null;
  const sets = draft.sets?.length ? draft.sets : null;
  if (!result && !opponent && !sets) return null;
  return { result, scoreFor: both ? draft.scoreFor : null, scoreAgainst: both ? draft.scoreAgainst : null, opponent, sets: sets ?? [] };
}
