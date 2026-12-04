import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Icon, Row, T, type IconName } from '@/components/ui';
import { useScreenInsets } from '@/lib/screenInsets';
import { colors, radius, space } from '@/theme';

/**
 * One page of the introduction: content that scrolls on small phones, actions that stay put.
 * A hero takes whatever height the words leave free, so they never sit on top of the picture.
 */
export function IntroPage({ children, footer, hero }: { children: ReactNode; footer: ReactNode; hero?: ReactNode }) {
  const insets = useScreenInsets();
  return (
    <View style={{ flex: 1 }}>
      {hero}
      <ScrollView style={hero ? { flexGrow: 0, flexShrink: 1 } : { flex: 1 }} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>{children}</ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + space.lg }]}>{footer}</View>
    </View>
  );
}

export function IntroTitle({ title, body, large }: { title: string; body?: string; large?: boolean }) {
  return (
    <View>
      <T variant="display" accessibilityRole="header" style={large ? styles.titleLarge : styles.title}>{title}</T>
      {body ? <T variant="body" color={colors.textMuted} style={styles.lead}>{body}</T> : null}
    </View>
  );
}

export function IntroRow({ icon, title, body, color = colors.gold }: { icon: IconName; title: string; body: string; color?: string }) {
  return (
    <Row gap={space.md}>
      <View style={styles.bubble}><Icon name={icon} size={24} color={color} /></View>
      <View style={{ flex: 1 }}>
        <T variant="bodyStrong" style={styles.rowTitle}>{title}</T>
        <T variant="body" color={colors.textMuted}>{body}</T>
      </View>
    </Row>
  );
}

export function IntroSteps({ steps }: { steps: string[] }) {
  return (
    <View style={{ gap: space.lg }}>
      {steps.map((step, i) => (
        <Row key={step} align="flex-start" gap={space.md}>
          <View style={styles.number}><T variant="bodyStrong" color={colors.textInverse}>{i + 1}</T></View>
          <T variant="body" style={styles.stepText}>{step}</T>
        </Row>
      ))}
    </View>
  );
}

export const IntroCard = ({ children }: { children: ReactNode }) => <View style={styles.card}>{children}</View>;

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: space.xl, paddingVertical: space.md, gap: space.xl, width: '100%', maxWidth: 560, alignSelf: 'center' },
  footer: { paddingHorizontal: space.xl, paddingTop: space.md, gap: space.sm, width: '100%', maxWidth: 560, alignSelf: 'center' },
  title: { fontSize: 32, lineHeight: 38 },
  titleLarge: { fontSize: 40, lineHeight: 46 },
  lead: { marginTop: space.md, fontSize: 18, lineHeight: 26 },
  bubble: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 17, lineHeight: 23 },
  number: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  stepText: { flex: 1, fontSize: 17, lineHeight: 25, paddingTop: 3 },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.xl, gap: space.lg },
});
