import { router } from 'expo-router';
import { Linking, View } from 'react-native';
import { useDismissWellbeing, usePause, useWellbeing } from '@/api/training';
import { Appear, Button, Card, Icon, Row, T } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { colors, space } from '@/theme';

/**
 * A quiet, private nudge on the dashboard (A3). Never a warning colour, never
 * blocking, one at a time, and dismissible for a few days.
 */
export function WellbeingCard() {
  const wellbeing = useWellbeing();
  const dismiss = useDismissWellbeing();
  const pause = usePause();
  const { t } = useT();
  if (pause.data?.paused) {
    // While paused, the pause itself is the message; training nudges would be noise.
    return (
      <Appear>
      <Card accent={colors.lume} style={{ marginTop: space.md }} label={t('a.pause.card.title')} onPress={() => router.push('/pause')}>
        <Row align="flex-start">
          <Icon name="anchor" color={colors.lume} />
          <View style={{ flex: 1 }}>
            <T variant="heading">{t('a.pause.card.title')}</T>
            <T variant="small" style={{ marginTop: space.xs }}>{t('a.pause.card.body')}</T>
          </View>
        </Row>
      </Card>
      </Appear>
    );
  }
  const signal = wellbeing.data?.signals[0];
  if (!signal) return null;
  const resource = wellbeing.data!.resource;
  return (
    // Dismissing it ("I'm fine") lets it fade away instead of vanishing.
    <Appear key={signal.key}>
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
            <Button label={t('a.wellbeing.fine')} variant="ghost" small onPress={() => dismiss.mutate()} loading={dismiss.isPending} />
          </Row>
        </View>
      </Row>
    </Card>
    </Appear>
  );
}
