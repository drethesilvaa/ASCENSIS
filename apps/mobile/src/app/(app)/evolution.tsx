import { getRace, RACES, REATTUNE_COOLDOWN_DAYS } from '@ascensis/engine';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useCharacterHistory, useOverview } from '@/api/hooks';
import { Portrait } from '@/components/art/Portrait';
import { RequirementList } from '@/components/game';
import { Async, Button, Card, Icon, Notice, Pill, Row, Screen, Section, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { colors, space } from '@/theme';

const STAGE = ['Human', 'Wakened', 'Attuned forms', 'Exalted forms'];

export default function Evolution() {
  const overview = useOverview();
  const history = useCharacterHistory();
  const evolve = useApiMutation<string>((raceKey) => ({ path: '/character/evolve', method: 'POST', body: { raceKey } }));
  const [confirm, setConfirm] = useState<string | null>(null);

  return (
    <Screen title="Evolution" subtitle="Forms are expressions of how you have trained. None is stronger than another, and no choice is final." back refreshing={overview.isRefetching} onRefresh={() => void overview.refetch()} glow={getRace(overview.data?.character.raceKey ?? 'human')?.palette.glow}>
      <Async query={overview}>
        {(o) => {
          const current = getRace(o.character.raceKey)!;
          const options = new Map(o.evolutions.map((e) => [e.raceKey, e]));
          return (
            <>
              <Card accent={current.palette.primary} style={{ alignItems: 'center' }}>
                <Portrait appearance={o.character.appearance} raceKey={current.key} size={150} />
                <T variant="label" color={current.palette.primary} style={{ marginTop: space.sm }}>{current.aspect}</T>
                <T variant="title">{current.name}</T>
                <T variant="lore" center style={{ marginTop: space.sm }}>{current.lore}</T>
              </Card>
              {evolve.error ? <View style={{ marginTop: space.md }}><Notice tone="danger">{errorMessage(evolve.error)}</Notice></View> : null}

              {[1, 2, 3].map((stage) => {
                const races = RACES.filter((r) => r.stage === stage && r.key !== current.key);
                if (races.length === 0) return null;
                return (
                  <Section key={stage} title={STAGE[stage]!}>
                    {races.map((race) => {
                      const option = options.get(race.key);
                      const reachable = !!option;
                      const reattune = reachable && race.stage === current.stage;
                      return (
                        <Card key={race.key} style={{ marginBottom: space.md, opacity: reachable ? 1 : 0.6 }} accent={option?.eligible ? race.palette.primary : undefined}>
                          <Row align="flex-start">
                            <Portrait appearance={o.character.appearance} raceKey={race.key} size={64} round />
                            <View style={{ flex: 1 }}>
                              <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
                                <T variant="heading" color={race.palette.primary}>{race.name}</T>
                                <Pill label={race.aspect} color={race.palette.primary} />
                              </Row>
                              <T variant="lore" style={{ fontSize: 15, lineHeight: 20 }}>{race.tagline}</T>
                            </View>
                          </Row>
                          <T variant="small" style={{ marginTop: space.sm }}>{race.lore}</T>
                          {reachable ? (
                            <View style={{ marginTop: space.md }}>
                              <RequirementList requirements={option.requirements} />
                              {confirm === race.key ? (
                                <View style={{ marginTop: space.md }}>
                                  <T variant="small">{reattune ? `Re-attune to ${race.name}? Your ${current.name} form stays in your history. You can re-attune again in ${REATTUNE_COOLDOWN_DAYS} days.` : `Become ${race.name}? Your time as ${current.name} stays in your history.`}</T>
                                  <Row style={{ marginTop: space.sm }}>
                                    <Button label="Not yet" variant="ghost" onPress={() => setConfirm(null)} style={{ flex: 1 }} />
                                    <Button label={reattune ? 'Re-attune' : 'Evolve'} loading={evolve.isPending} onPress={() => evolve.mutate(race.key, { onSettled: () => setConfirm(null) })} style={{ flex: 1 }} />
                                  </Row>
                                </View>
                              ) : option.eligible ? (
                                <Button label={reattune ? `Re-attune to ${race.name}` : `Become ${race.name}`} icon="flame" onPress={() => setConfirm(race.key)} style={{ marginTop: space.md }} />
                              ) : null}
                            </View>
                          ) : (
                            <Row gap={space.xs} style={{ marginTop: space.sm }}><Icon name="lock" size={14} color={colors.textFaint} /><T variant="tiny">Reached from {race.from.map((f) => getRace(f)?.name).join(', ')}.</T></Row>
                          )}
                        </Card>
                      );
                    })}
                  </Section>
                );
              })}

              <Section title="Forms you have held">
                <Card style={{ paddingVertical: space.sm }}>
                  <Row style={{ paddingVertical: space.sm }}><Icon name="footprint" size={18} color={colors.textMuted} /><T variant="body" style={{ flex: 1 }}>Human</T><T variant="tiny">{history.data ? formatDate(history.data.createdAt, false) : ''}</T></Row>
                  {(history.data?.evolutions ?? []).map((e) => (
                    <Row key={e.id} style={{ paddingVertical: space.sm }}>
                      <Icon name="flame" size={18} color={colors.lume} />
                      <T variant="body" style={{ flex: 1 }}>{e.to}{e.reattunement ? ' (re-attuned)' : ''}</T>
                      <T variant="tiny">{formatDate(e.createdAt, false)}</T>
                    </Row>
                  ))}
                </Card>
                <T variant="tiny" center style={{ marginTop: space.sm }}>Nothing here is ever erased.</T>
              </Section>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
