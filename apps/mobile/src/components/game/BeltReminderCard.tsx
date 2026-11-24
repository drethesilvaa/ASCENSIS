import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useBelts } from '@/api/belts';
import { useCoaching } from '@/api/community';
import { useMe } from '@/api/hooks';
import { getSecret, setSecret } from '@/api/storage';
import { Button, Card, Icon, IconButton, Row, T } from '@/components/ui';
import { colors, space } from '@/theme';

const DISCIPLINE = 'bjj';
const DISMISSED_KEY = 'ascensis.belt-reminder-dismissed.v1';

/**
 * Home reminder for a jiu-jitsu athlete who has not recorded a belt yet.
 * With a coach on Ascensis, the coach records it (verified at once); without
 * one, the athlete records it in Milestones. Gone once a belt exists, or
 * for good after the athlete dismisses it on this device.
 */
export function BeltReminderCard() {
  const me = useMe();
  const belts = useBelts();
  const coaching = useCoaching();
  const [dismissed, setDismissed] = useState<boolean | null>(null);

  useEffect(() => {
    void getSecret(DISMISSED_KEY).then((v) => setDismissed(!!v)).catch(() => setDismissed(false));
  }, []);

  const trainsBjj = !!me.data?.disciplines.some((d) => d.disciplineKey === DISCIPLINE);
  const hasBelt = !!belts.data?.items.some((i) => i.disciplineKey === DISCIPLINE && i.current);
  if (dismissed !== false || !trainsBjj || !belts.data || hasBelt) return null;

  const coach = coaching.data?.find((r) => r.role === 'athlete' && r.disciplineKey === DISCIPLINE && r.status !== 'declined' && !r.expired);
  const coachName = coach?.coach?.name ?? 'Your coach';

  const dismiss = () => {
    setDismissed(true);
    void setSecret(DISMISSED_KEY, new Date().toISOString()).catch(() => undefined);
  };
  const recordBelt = () => router.push({ pathname: '/milestones/record', params: { discipline: DISCIPLINE, kind: 'belt' } });

  return (
    <Card accent={colors.gold} style={{ marginTop: space.md }}>
      <Row align="flex-start">
        <Icon name="crest" color={colors.gold} />
        <View style={{ flex: 1 }}>
          <T variant="heading">Add your jiu-jitsu belt</T>
          <T variant="small" style={{ marginTop: space.xs }}>
            {coach
              ? coach.status === 'verified'
                ? `${coachName} can record your belt, and it counts as verified. Or record it yourself in Milestones.`
                : `Once ${coachName} is verified, they can record your belt for you. Until then, record it yourself in Milestones.`
              : 'Train with a coach on Ascensis? Ask them to invite you, and they can record your belt verified. No coach here? Record it yourself in Milestones.'}
          </T>
        </View>
        <IconButton name="close" label="Dismiss belt reminder" onPress={dismiss} />
      </Row>
      <Row style={{ marginTop: space.md }}>
        <Button label="Record my belt" icon="plus" small onPress={recordBelt} style={{ flex: 1 }} />
        {coach ? null : <Button label="I have a coach" icon="ruler" variant="secondary" small onPress={() => router.push('/coaching')} style={{ flex: 1 }} />}
      </Row>
    </Card>
  );
}
