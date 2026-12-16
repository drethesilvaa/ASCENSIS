import { duelValuesShareable, getAssessmentType, TEST_DUEL } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useFriends, useRivalries, useTestFriends } from '@/api/hooks';
import type { PlayerCard, RivalryView } from '@/api/types';
import { PlayerRow } from '@/components/game';
import { Async, Button, Card, EmptyState, Field, Icon, Notice, Row, Screen, Section, T } from '@/components/ui';
import { trMaybe, useT } from '@/lib/i18n';
import { track } from '@/services/monitoring';
import { colors, space } from '@/theme';

const firstName = (name: string) => name.split(' ')[0] || name;

/**
 * Duel a friend on one standardized test (R9): both take it within a week and
 * the best score wins. Opened from the test screen, or as a rematch. Friends
 * who share their results show their latest score; nobody's measured value is
 * ever shown.
 */
export default function TestDuel() {
  const { t } = useT();
  const { typeKey, opponentId } = useLocalSearchParams<{ typeKey: string; opponentId?: string }>();
  const def = getAssessmentType(typeKey);
  const friends = useFriends();
  const shared = useTestFriends(def?.standardized ? def.key : undefined).data;
  const board = useRivalries();
  const [pickedId, setPickedId] = useState<string | null>(opponentId ?? null);
  const [message, setMessage] = useState('');
  const send = useApiMutation<Record<string, unknown>, RivalryView>((body) => ({ path: '/rivalries', method: 'POST', body }));

  if (!def?.standardized) return <Screen title={t('a.duel.title')} back><EmptyState icon="warning" title={t('a.asm.unknown')} /></Screen>;
  const scoreOf = new Map(shared?.friends.map((f) => [f.player.userId, f.score]) ?? []);
  const picked: PlayerCard | null = friends.data?.friends.find((f) => f.player.userId === pickedId)?.player ?? null;
  const full = !!board.data && board.data.slots.used >= board.data.slots.max;
  const blocker = full ? t('a.duel.full', { max: board.data!.slots.max }) : !picked ? t('a.duel.pick') : null;

  return (
    <Screen
      title={t('a.duel.title')}
      subtitle={def.name}
      back
      footer={
        <View>
          {blocker ? <T variant="tiny" center color={colors.warning} style={{ marginBottom: space.sm }}>{blocker}</T> : null}
          {send.error ? <View style={{ marginBottom: space.sm }}><Notice tone="danger">{errorMessage(send.error)}</Notice></View> : null}
          <Button
            label={picked ? t('a.duel.send', { name: firstName(picked.name) }) : t('a.duel.title')}
            icon="swords"
            loading={send.isPending}
            disabled={!!blocker}
            onPress={() => send.mutate({ opponentId: picked!.userId, metric: TEST_DUEL.metric, testKey: def.key, shareValues: duelValuesShareable(def.key), message: message.trim() || undefined }, { onSuccess: (r) => { track('test_duel_sent', { typeKey: def.key }); router.replace(`/rivalries/${r.id}`); } })}
          />
        </View>
      }>
      <Card accent={colors.gold}>
        <Row gap={space.sm}>
          <Icon name="swords" size={16} color={colors.gold} />
          <T variant="label" color={colors.gold} style={{ flex: 1 }}>{t('a.duel.kicker', { days: TEST_DUEL.days })}</T>
        </Row>
        <T variant="body" style={{ marginTop: space.sm }}>{t('a.duel.rules', { test: trMaybe(def.name), days: TEST_DUEL.days })}</T>
        <T variant="tiny" style={{ marginTop: space.sm }}>{t('a.duel.counts')}</T>
        <T variant="small" color={colors.text} style={{ marginTop: space.sm }}>{t(duelValuesShareable(def.key) ? 'a.duel.shares' : 'a.duel.pointsOnly')}</T>
      </Card>

      <Section title={t('a.duel.friend')} style={{ marginTop: space.lg }}>
        <Async query={friends}>
          {(f) => f.friends.length === 0
            ? <EmptyState icon="users" title={t('a.duel.noFriends')} body={t('a.duel.noFriendsBody')} action={t('a.duel.findFriends')} onAction={() => router.push('/friends')} />
            : (
              <Card style={{ paddingVertical: space.xs }}>
                {f.friends.map(({ player }) => {
                  const on = player.userId === pickedId;
                  const score = scoreOf.get(player.userId);
                  return (
                    <PlayerRow
                      key={player.userId}
                      player={player}
                      highlight={on}
                      onPress={() => setPickedId(on ? null : player.userId)}
                      right={
                        <Row gap={space.sm}>
                          {score !== undefined ? <T variant="small" color={colors.textMuted}>{t('a.duel.best', { score })}</T> : null}
                          <Icon name={on ? 'check' : 'swords'} size={16} color={on ? colors.gold : colors.lume} />
                        </Row>
                      }
                    />
                  );
                })}
              </Card>
            )}
        </Async>
      </Section>

      {picked ? (
        <Section title={t('a.duel.word')}>
          <Field label={t('a.duel.message')} value={message} onChangeText={setMessage} maxLength={200} placeholder={t('a.duel.placeholder')} />
          <T variant="tiny">{t('a.duel.starts')}</T>
        </Section>
      ) : null}
    </Screen>
  );
}
