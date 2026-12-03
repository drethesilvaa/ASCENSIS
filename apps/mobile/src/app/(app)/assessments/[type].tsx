import { ASSESSMENT_TYPES, attributesForAssessment, getAssessmentType, XP_RULES } from '@ascensis/engine';
import { useT } from '@/lib/i18n';
import type { AgeGraded } from '@/api/training';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { useApiMutation, useAssessmentCatalog, useMe, useOverview, usePlayer, useTestFriends } from '@/api/hooks';
import type { Assessment, Overview, Progress } from '@/api/types';
import { TestChanges, WhatYouGet } from '@/components/game/TestReward';
import { PlayerRow } from '@/components/game';
import { ShareActivitySheet, shareDataFromAssessment, type ShareCardData } from '@/components/game/ShareCard';
import { rankName } from '@/lib/names';
import { canShareImages } from '@/services/shareImage';
import { Button, Card, EmptyState, Icon, Notice, Pill, Row, Screen, Section, T, Toggle } from '@/components/ui';
import { AssessmentInput, useResultUnits } from '@/components/game/AssessmentInput';
import { hasTestTimer, TestTimer } from '@/components/game/TestTimer';
import { isProvisional, surfaceOf } from '@/lib/assessmentLinks';
import { formatAssessmentValue, formatDate, retestIn } from '@/lib/format';
import { track } from '@/services/monitoring';
import { useUnits } from '@/lib/units';
import { colors, space } from '@/theme';

interface Result {
  assessment: Assessment;
  score: number;
  ageGraded?: AgeGraded | null;
  capped: boolean;
  issues: { code?: string; message: string }[];
  xpAwarded: number;
  progress: Progress;
}


const FALLBACK_DEF = ASSESSMENT_TYPES[0]!;

export default function RecordAssessment() {
  const { t } = useT();
  const units = useUnits();
  const { type: typeKey, from: fromParam, prefill, at, activityId } = useLocalSearchParams<{ type: string; from?: string; prefill?: string; at?: string; activityId?: string }>();
  const from = surfaceOf(fromParam);
  const def = getAssessmentType(typeKey);
  // Hooks before the early return: a placeholder def keeps the call order stable.
  const { toStored } = useResultUnits(def ?? FALLBACK_DEF);
  const catalog = useAssessmentCatalog();
  const me = useMe();
  // Confirming a result from a logged session (R8): its value, dated when the session started.
  const fromSession = prefill && at && Number.isFinite(Number(prefill)) && !Number.isNaN(Date.parse(at)) ? { value: Number(prefill), at, activityId: activityId ?? null } : null;
  const [value, setValue] = useState<number | null>(fromSession?.value ?? null);
  const [confirmed, setConfirmed] = useState(false);
  const [sharing, setSharing] = useState<ShareCardData | null>(null);
  const player = usePlayer(me.data?.id).data?.player;
  const [source, setSource] = useState<'standardized_test' | 'self_reported'>(def?.administration === 'coach_gym' ? 'self_reported' : 'standardized_test');
  const [result, setResult] = useState<Result | null>(null);
  // Attributes as they were when Record was pressed, for the "Mobility ? → 46" headline.
  const [before, setBefore] = useState<Overview['attributes'] | null>(null);
  const overview = useOverview();
  const [protocolOpen, setProtocolOpen] = useState<boolean | null>(null);
  const record = useApiMutation<Record<string, unknown>, Result>((body) => ({ path: '/assessments', method: 'POST', body }));
  const funnel = useTestFunnel(def?.key ?? typeKey, from, catalog.data ? !catalog.data.types.find((x) => x.key === def?.key)?.latest : null, value !== null, !!result);

  if (!def) return <Screen title={t('a.asm.assessment')} back><EmptyState icon="warning" title={t('a.asm.unknown')} /></Screen>;
  const latest = catalog.data?.types.find((t) => t.key === def.key)?.latest ?? null;
  const wait = retestIn(latest, def.retestDays);
  const showProtocol = protocolOpen ?? !latest;
  const administration = def.administration ?? 'self_guided';
  const needsBodyweight = def.normalize === 'per_bodyweight' && me.data && !me.data.profile.bodyweightKg;
  const derivedOnly = !def.standardized && def.inputKind !== 'rating' && def.inputKind !== 'load';
  const apiError = record.error instanceof ApiError ? record.error : null;

  if (result) {
    return (
      <Screen title={t('a.asm.recorded')} back>
        <Card accent={colors.gold} style={{ alignItems: 'center', paddingVertical: space.xl }}>
          <T variant="label">{def.name}</T>
          <T variant="title" style={{ marginTop: space.xs }}>{formatAssessmentValue(result.assessment.rawValue, result.assessment.unit, units)}</T>
          <T variant="number" color={colors.gold} style={{ marginTop: space.sm, fontSize: 48, lineHeight: 56 }}>{Math.round(result.score)}</T>
          <T variant="label">{t('a.asm.score')}</T>
          {result.ageGraded ? (
            <T variant="small" style={{ marginTop: space.sm }} accessibilityLabel={t('a.asm.agLabel', { score: Math.round(result.ageGraded.gradedScore), bracket: result.ageGraded.bracket.label })}>
              {t('a.asm.ag', { bracket: result.ageGraded.bracket.label })}<T variant="bodyStrong" color={colors.gold}>{Math.round(result.ageGraded.gradedScore)}</T>
            </T>
          ) : null}
          {result.xpAwarded > 0 ? <T variant="small" color={colors.gold} style={{ marginTop: space.sm }}>+{result.xpAwarded} XP</T> : <T variant="tiny" style={{ marginTop: space.sm }}>{t('a.asm.xpCooldown', { days: XP_RULES.assessment.cooldownDays })}</T>}
        </Card>
        {result.capped ? <Notice tone="warning" title={t('a.asm.cappedTitle')}>{t('a.asm.cappedBody')}</Notice> : null}
        {result.assessment.status === 'flagged' ? (
          <>
            <Notice tone="warning" title={t('a.asm.heldTitle')}>{t('a.asm.heldBody')}</Notice>
            <Button label={t('a.asm.askReview')} icon="flag" variant="secondary" small onPress={() => router.push({ pathname: '/reviews/new', params: { assessmentId: result.assessment.id, label: `${def.name} · ${formatDate(result.assessment.measuredAt, false)}` } })} style={{ alignSelf: 'flex-start', marginBottom: space.md }} />
          </>
        ) : null}
        <TestChanges typeKey={def.key} before={before} progress={result.progress} />
        <T variant="small" center style={{ marginVertical: space.md }}>{t('a.asm.repeat')}</T>
        {canShareImages && result.assessment.status !== 'flagged' ? (
          <Button
            label={t('a.share.result')}
            icon="share"
            variant="secondary"
            onPress={() => setSharing(shareDataFromAssessment({
              typeKey: def.key, name: def.name, score: result.score, value: formatAssessmentValue(result.assessment.rawValue, result.assessment.unit, units),
              measuredAt: result.assessment.measuredAt, xp: result.xpAwarded, attribute: attributesForAssessment(def.key)[0]?.name ?? null, ageGraded: result.ageGraded,
            }, player ? { name: player.name, rank: `${rankName(player.rankKey, player.rankName)} · Lv ${player.level}` } : null))}
            style={{ marginBottom: space.sm }}
          />
        ) : null}
        <Button label={t('a.common.done')} onPress={() => router.back()} />
        <ShareActivitySheet data={sharing} onClose={() => setSharing(null)} />
      </Screen>
    );
  }

  return (
    <Screen title={def.name} back footer={derivedOnly ? undefined : <Button label={t('a.asm.record')} onPress={() => { track('assessment_started', { typeKey: def.key, administration }); setBefore(overview.data?.attributes ?? null); record.mutate({ typeKey: def.key, rawValue: toStored(value), source: def.standardized ? source : 'self_reported', protocolDetails: { administration, protocolVersion: def.protocolVersion ?? '1' }, from, firstTime: funnel.firstTime, ...(fromSession ? { measuredAt: fromSession.at, note: `Confirmed from a logged session on ${fromSession.at.slice(0, 10)}` } : {}) }, { onSuccess: (next) => { if (latest) track('assessment_retested', { typeKey: def.key }); setResult(next); } }); }} loading={record.isPending} disabled={value === null || !!needsBodyweight || (!!fromSession && !confirmed)} />}>
      {/* Where you stand on this test, first: last result and when it is worth repeating. */}
      <Card>
        <Row gap={space.sm}>
          <Icon name={def.standardized ? 'ruler' : 'edit'} size={16} color={colors.gold} />
          <T variant="label" color={colors.gold} style={{ flex: 1 }}>{def.standardized ? t('a.asm.standardized') : def.inputKind === 'rating' ? t('a.asm.rating') : t('a.asm.derived')}</T>
          {wait === 0 ? <Pill label={t('a.asm.due')} color={colors.success} icon="refresh" /> : wait !== null ? <T variant="tiny">{t('a.asm.nextIn', { days: wait })}</T> : null}
        </Row>
        {latest ? (
          <Row style={{ justifyContent: 'space-between', marginTop: space.md }}>
            <View style={{ flex: 1 }}>
              <T variant="tiny">{t('a.asm.last')}</T>
              <T variant="heading">{formatAssessmentValue(latest.rawValue, latest.unit, units)}</T>
              <T variant="tiny">{formatDate(latest.measuredAt)}{isProvisional(latest) ? ` · ${t('a.confirm.provisional')}` : ''}</T>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <T variant="number" color={colors.gold} style={{ fontSize: 34, lineHeight: 40 }}>{Math.round(latest.score)}</T>
              <T variant="label">{t('a.asm.score')}</T>
            </View>
          </Row>
        ) : (
          <T variant="small" style={{ marginTop: space.sm }}>{def.standardized ? t('a.asm.notTaken') : t('a.asm.notRated')}</T>
        )}
      </Card>

      {derivedOnly ? null : <WhatYouGet typeKey={def.key} />}
      {def.standardized ? <FriendsWhoTested typeKey={def.key} /> : null}

      {derivedOnly ? (
        <View style={{ marginTop: space.lg }}>
          <Notice title={t('a.asm.noForm')}>{t('a.asm.noFormBody')}</Notice>
          <Button label={t('a.asm.logActivity')} variant="secondary" onPress={() => router.push('/log')} />
        </View>
      ) : (
        <Section title={t('a.asm.yourResult')} style={{ marginTop: space.lg }}>
          {needsBodyweight ? (
            <Notice tone="warning" title={t('a.asm.bwNeeded')}>
              <View>
                <T variant="small" color={colors.text}>{t('a.asm.bwNeededBody')}</T>
                <Button label={t('a.asm.openProfile')} variant="secondary" small onPress={() => router.push('/profile/edit')} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} />
              </View>
            </Notice>
          ) : null}
          {record.error ? <Notice tone="danger" title={errorMessage(record.error)}>{apiError?.issues.length ? apiError.issues.map((i) => i.message).join(' ') : t('a.asm.nothingRecorded')}</Notice> : null}

          {fromSession ? (
            <Card style={{ marginBottom: space.lg }}>
              <Row gap={space.sm}>
                <Icon name="link" size={16} color={colors.gold} />
                <T variant="label" color={colors.gold} style={{ flex: 1 }}>{t('a.confirm.from', { date: formatDate(fromSession.at) })}</T>
              </Row>
              <Toggle label={def.unit === 'sec' && def.better === 'lower' ? t('a.confirm.checkDistance') : t('a.confirm.checkEffort')} value={confirmed} onChange={setConfirmed} />
              {!confirmed ? <T variant="tiny">{t('a.confirm.checkNeeded')}</T> : null}
            </Card>
          ) : hasTestTimer(def.key) ? <TestTimer typeKey={def.key} onTime={setValue} /> : null}
          <AssessmentInput def={def} value={value} onChange={setValue} source={source} onSource={setSource} />
        </Section>
      )}

      {/* The protocol: open until you have done the test once, then one tap away. */}
      <Card style={{ marginTop: space.lg }}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: showProtocol }} hitSlop={8} onPress={() => setProtocolOpen(!showProtocol)}>
          <Row gap={space.sm}>
            <Icon name="book" size={16} color={colors.textMuted} />
            <T variant="bodyStrong" style={{ flex: 1 }}>{t('a.asm.protocolTitle')}</T>
            <Icon name={showProtocol ? 'chevronDown' : 'chevronRight'} size={16} color={colors.textMuted} />
          </Row>
        </Pressable>
        {administration === 'coach_gym' ? <Notice tone="warning" title={t('a.asm.coachRequired')}>{t('a.asm.coachRequiredBody')}</Notice> : administration === 'device' ? <Notice tone="info" title={t('a.asm.deviceRequired')}>{t('a.asm.deviceRequiredBody')}</Notice> : null}
        {showProtocol ? (
          <>
            <T variant="body" style={{ marginTop: space.md }}>{def.protocol}</T>
            <T variant="tiny" style={{ marginTop: space.sm }}>{t('a.asm.retestEvery', { days: def.retestDays })}</T>
          </>
        ) : null}
      </Card>
    </Screen>
  );
}

/**
 * "3 friends have taken this test" (R9): friends who share test results, with
 * their latest score one tap away, and "Duel a friend" beside it: a week to
 * both take this test, best score wins. The line hides while no friend has
 * shared a result; the duel action stays.
 */
function FriendsWhoTested({ typeKey }: { typeKey: string }) {
  const { t } = useT();
  const friends = useTestFriends(typeKey).data;
  const [open, setOpen] = useState(false);
  const duel = () => {
    track('test_duel_opened', { typeKey });
    router.push({ pathname: '/rivalries/duel', params: { typeKey } });
  };
  return (
    <Card style={{ marginTop: space.md }}>
      {friends?.count ? (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)}>
          <Row gap={space.sm}>
            <Icon name="users" size={16} color={colors.lume} />
            <T variant="bodyStrong" style={{ flex: 1 }}>{friends.count === 1 ? t('a.friends.takenOne') : t('a.friends.takenMany', { count: friends.count })}</T>
            <T variant="small" color={colors.lume}>{t('a.friends.compare')}</T>
            <Icon name={open ? 'chevronDown' : 'chevronRight'} size={16} color={colors.textMuted} />
          </Row>
        </Pressable>
      ) : (
        <Row gap={space.sm}>
          <Icon name="users" size={16} color={colors.lume} />
          <T variant="small" style={{ flex: 1 }}>{t('a.duel.pitch')}</T>
        </Row>
      )}
      {open && friends?.count ? (
        <View style={{ marginTop: space.sm }}>
          {friends.friends.map((f) => (
            <PlayerRow key={f.player.userId} player={f.player} onPress={() => router.push(`/players/${f.player.userId}`)} right={<T variant="bodyStrong" color={colors.gold}>{f.score}</T>} />
          ))}
        </View>
      ) : null}
      <Button label={t('a.duel.title')} icon="swords" variant="secondary" small onPress={duel} style={{ marginTop: space.md, alignSelf: 'flex-start' }} />
    </Card>
  );
}

/**
 * The test screen's part of the assessment funnel: `assessment_opened` once the
 * catalogue says whether this is a first attempt, and `assessment_abandoned`
 * when the screen closes without a recorded result. The `from` and
 * `firstTime` it returns go into the record request, where monitoring turns
 * them into `assessment_recorded` properties (the API ignores them).
 */
function useTestFunnel(typeKey: string, from: string, firstTime: boolean | null, hasValue: boolean, recorded: boolean) {
  const opened = useRef(false);
  const state = useRef({ typeKey, from, hasValue, recorded });
  useEffect(() => {
    state.current = { typeKey, from, hasValue, recorded };
  }, [typeKey, from, hasValue, recorded]);

  useEffect(() => {
    if (opened.current || firstTime === null) return;
    opened.current = true;
    track('assessment_opened', { typeKey, from, firstTime });
  }, [typeKey, from, firstTime]);

  useEffect(() => () => {
    const s = state.current;
    if (opened.current && !s.recorded) track('assessment_abandoned', { typeKey: s.typeKey, from: s.from, hadValue: s.hasValue });
  }, []);

  return { firstTime: firstTime ?? undefined };
}
