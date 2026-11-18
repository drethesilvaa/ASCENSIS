import { router } from 'expo-router';
import { Linking, View } from 'react-native';
import { useDismissWellbeing, usePause, useWellbeing } from '@/api/training';
import { Button, Card, Icon, Row, T } from '@/components/ui';
import { colors, space } from '@/theme';

/**
 * A quiet, private nudge on the dashboard (A3). Never a warning colour, never
 * blocking, one at a time, and dismissible for a few days.
 */
export function WellbeingCard() {
  const wellbeing = useWellbeing();
  const dismiss = useDismissWellbeing();
  const pause = usePause();
  if (pause.data?.paused) {
    // While paused, the pause itself is the message; training nudges would be noise.
    return (
      <Card accent={colors.lume} style={{ marginTop: space.md }} label="Paused" onPress={() => router.push('/pause')}>
        <Row align="flex-start">
          <Icon name="anchor" color={colors.lume} />
          <View style={{ flex: 1 }}>
            <T variant="heading">Paused — your progress is held</T>
            <T variant="small" style={{ marginTop: space.xs }}>Nothing loses confidence while you are away. Quests are gentle for now. Tap to end the pause when you are ready.</T>
          </View>
        </Row>
      </Card>
    );
  }
  const signal = wellbeing.data?.signals[0];
  if (!signal) return null;
  const resource = wellbeing.data!.resource;
  return (
    <Card accent={colors.lume} style={{ marginTop: space.md }} label={signal.title}>
      <Row align="flex-start">
        <Icon name={signal.key === 'fuel' ? 'utensils' : signal.key === 'rest_day' ? 'moon' : 'heart'} color={colors.lume} />
        <View style={{ flex: 1 }}>
          <T variant="heading">{signal.title}</T>
          <T variant="small" style={{ marginTop: space.xs }}>{signal.body}</T>
          <Row gap={space.sm} style={{ marginTop: space.sm, flexWrap: 'wrap' }}>
            {signal.showResource ? (
              <Button label={resource.label} variant="secondary" small icon="link" onPress={() => void Linking.openURL(resource.url)} />
            ) : null}
            <Button label="Thanks, I'm fine" variant="ghost" small onPress={() => dismiss.mutate()} loading={dismiss.isPending} />
          </Row>
        </View>
      </Row>
    </Card>
  );
}
