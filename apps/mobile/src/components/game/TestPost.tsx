import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import type { TestFeedItem } from '@/api/types';
import { Avatar } from '@/components/art/Avatar';
import { Button, Card, Icon, Row, T } from '@/components/ui';
import { testHref } from '@/lib/assessmentLinks';
import { relativeTime } from '@/lib/format';
import { trMaybe, useT } from '@/lib/i18n';
import { colors, space } from '@/theme';

/**
 * A friend's standardized test score in the feed (R9): who, which test, the
 * attribute it feeds and the score. Never the measured value. "Take it" opens
 * the same test.
 */
export function TestPost({ item }: { item: TestFeedItem }) {
  const { t } = useT();
  const { player, test } = item;
  return (
    <Card style={{ marginBottom: space.sm }}>
      <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(`Open ${player.name}`)} onPress={() => router.push(`/players/${player.userId}`)} style={{ marginBottom: space.md }}>
        <Row>
          <Avatar photoUrl={player.photoUrl} size={36} label={`${player.name}'s profile photo`} />
          <View style={{ flex: 1 }}>
            <T variant="bodyStrong" numberOfLines={1}>{player.name}</T>
            <T variant="tiny">{relativeTime(test.measuredAt)} · {t('a.feed.test')}</T>
          </View>
        </Row>
      </Pressable>
      <Row align="flex-start">
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.goldSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="ruler" size={20} color={colors.goldDeep} />
        </View>
        <View style={{ flex: 1 }}>
          <T variant="heading" numberOfLines={1}>{test.name}</T>
          {test.attribute ? <T variant="tiny">{test.attribute.name}</T> : null}
        </View>
        <T variant="number" color={colors.gold} style={{ fontSize: 28, lineHeight: 34 }}>{test.score}</T>
      </Row>
      <Button label="Take it" small variant="ghost" icon="ruler" onPress={() => router.push(testHref(test.typeKey, 'feed'))} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
    </Card>
  );
}
