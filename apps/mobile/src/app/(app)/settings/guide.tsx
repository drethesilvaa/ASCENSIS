import { View } from 'react-native';
import { GUIDE_TOPICS } from '@/components/game/guideContent';
import { Card, Icon, Row, Screen, Section, T } from '@/components/ui';
import { colors, space } from '@/theme';

const CHAPTERS = [...new Set(GUIDE_TOPICS.map((topic) => topic.chapter))];

/** The long version of the introduction: every topic on one page, to come back to. */
export default function Guide() {
  return (
    <Screen title="How Ascensis works" subtitle="Everything the introduction covers, in more detail." back>
      {CHAPTERS.map((chapter) => (
        <Section key={chapter} title={chapter}>
          {GUIDE_TOPICS.filter((topic) => topic.chapter === chapter).map((topic) => (
            <Card key={topic.title} style={{ marginBottom: space.md }}>
              <Row gap={space.md}>
                <Icon name={topic.icon} size={24} color={colors.gold} />
                <T variant="heading" style={{ flex: 1, fontSize: 19, lineHeight: 25 }}>{topic.title}</T>
              </Row>
              <T variant="body" color={colors.textMuted} style={{ marginTop: space.sm }}>{topic.body}</T>
              {topic.points?.map((point) => (
                <Row key={point} align="flex-start" gap={space.sm} style={{ marginTop: space.sm }}>
                  <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: colors.gold, marginTop: 9 }} />
                  <T variant="body" style={{ flex: 1 }}>{point}</T>
                </Row>
              ))}
            </Card>
          ))}
        </Section>
      ))}
    </Screen>
  );
}
