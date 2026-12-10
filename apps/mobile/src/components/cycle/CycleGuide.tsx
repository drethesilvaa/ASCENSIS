import { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInLeft, FadeInRight } from 'react-native-reanimated';
import { Button, Icon, ProgressBar, Row, T, useLinger, type IconName } from '@/components/ui';
import { IntroPage, IntroRow, IntroTitle } from '@/components/game/introParts';
import { useT } from '@/lib/i18n';
import { useScreenInsets } from '@/lib/screenInsets';
import { colors, radius, space } from '@/theme';
import { Blossom, cyclePalette as P } from './Blossom';
import { MOOD_STICKERS } from './MoodPicker';

type Row3 = { key: 'a' | 'b' | 'c'; icon: IconName };
type Page =
  | { id: 'p1' | 'p4'; rows: { key: 'a' | 'b'; icon: IconName }[] }
  | { id: 'p2' | 'p3' | 'p5'; rows: Row3[] };

const PAGES: Page[] = [
  { id: 'p1', rows: [{ key: 'a', icon: 'lock' }, { key: 'b', icon: 'heart' }] },
  { id: 'p2', rows: [{ key: 'a', icon: 'check' }, { key: 'b', icon: 'leaf' }, { key: 'c', icon: 'chevronRight' }] },
  { id: 'p3', rows: [{ key: 'a', icon: 'star' }, { key: 'b', icon: 'clock' }, { key: 'c', icon: 'plus' }] },
  { id: 'p4', rows: [{ key: 'a', icon: 'info' }, { key: 'b', icon: 'check' }] },
  { id: 'p5', rows: [{ key: 'a', icon: 'heart' }, { key: 'b', icon: 'leaf' }, { key: 'c', icon: 'lock' }] },
];

/**
 * The Cycle walkthrough, opened by the ? in the header. Same shape as the app
 * introduction, but never opens by itself: it is only here when she asks.
 */
export function CycleGuide({ open, onClose }: { open: boolean; onClose: () => void }) {
  const mounted = useLinger(open);
  return mounted ? <Guide visible={open} onClose={onClose} /> : null;
}

function Guide({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useT();
  const insets = useScreenInsets();
  const [[index, direction], setPage] = useState<[number, 1 | -1]>([0, 1]);
  const page = PAGES[index]!;
  const last = index === PAGES.length - 1;
  const go = (to: number) => setPage([to, to >= index ? 1 : -1]);

  return (
    <Modal animationType="fade" visible={visible} onRequestClose={() => (index > 0 ? go(index - 1) : onClose())} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <View style={[styles.top, { paddingTop: insets.top + space.md }]}>
          <ProgressBar value={index + 1} max={PAGES.length} height={4} color={P.rose} track={P.roseSoft} />
          <Row style={{ justifyContent: 'space-between' }}>
            {index > 0 ? (
              <Pressable accessibilityRole="button" accessibilityLabel={t('c.help.back')} onPress={() => go(index - 1)} style={styles.topButton}>
                <Icon name="chevronLeft" color={colors.textMuted} />
              </Pressable>
            ) : <View style={styles.topButton} />}
            {!last ? (
              <Pressable accessibilityRole="button" accessibilityLabel={t('c.help.skip')} onPress={onClose} style={[styles.topButton, { alignItems: 'flex-end' }]}>
                <T variant="body" color={colors.textMuted}>{t('c.help.skip')}</T>
              </Pressable>
            ) : null}
          </Row>
        </View>

        <Animated.View key={page.id} entering={(direction > 0 ? FadeInRight : FadeInLeft).duration(260)} style={{ flex: 1 }}>
          <IntroPage footer={<Button label={last ? t('c.help.done') : index === 0 ? t('c.help.start') : t('c.help.next')} onPress={last ? onClose : () => go(index + 1)} />}>
            <Illustration id={page.id} />
            <IntroTitle title={t(`c.help.${page.id}.title`)} body={t(`c.help.${page.id}.body`)} />
            {(page.rows as Row3[]).map((row) => (
              <IntroRow key={row.key} icon={row.icon} color={P.rose} title={t(`c.help.${page.id}.${row.key}.t` as 'c.help.p2.a.t')} body={t(`c.help.${page.id}.${row.key}.b` as 'c.help.p2.a.b')} />
            ))}
          </IntroPage>
        </Animated.View>
      </View>
    </Modal>
  );
}

/** Small stand-ins for the real components, so each page shows what it is talking about. */
function Illustration({ id }: { id: Page['id'] }) {
  const { t } = useT();
  const chip = (label: string, on = false) => (
    <View key={label} style={[styles.chip, on ? { backgroundColor: P.rose } : null]}>
      <T variant="small" color={on ? P.onRose : P.rose}>{label}</T>
    </View>
  );
  return (
    <View style={styles.visual}>
      {id === 'p1' ? (
        <Row gap={space.lg}>
          <Blossom size={44} />
          <Icon name="lock" size={30} color={P.rose} />
          <Icon name="heart" size={30} color={P.rose} />
        </Row>
      ) : null}
      {id === 'p2' ? (
        <View style={{ gap: space.sm, alignSelf: 'stretch' }}>
          <Row style={{ justifyContent: 'space-around' }}>
            {[0, 1, 2, 3, 4, 5, 6].map((d) => (
              <View key={d} style={[styles.day, d < 3 ? { backgroundColor: P.rose } : null, d >= 5 ? styles.dayEstimate : null]}>
                <T variant="small" color={d < 3 ? P.onRose : colors.text}>{10 + d}</T>
              </View>
            ))}
          </Row>
          <Row gap={space.md} style={{ justifyContent: 'center' }}>
            <View style={[styles.dot, { backgroundColor: P.rose }]} /><T variant="small">{t('c.legend.period')}</T>
            <Blossom size={12} /><T variant="small">{t('c.legend.symptoms')}</T>
            <View style={[styles.dot, styles.dayEstimate]} /><T variant="small">{t('c.legend.estimate')}</T>
          </Row>
        </View>
      ) : null}
      {id === 'p3' ? (
        <View style={{ gap: space.md, alignSelf: 'stretch' }}>
          <Row gap={space.sm}>{chip(t('c.tab.day'))}{chip(t('c.tab.agenda'), true)}</Row>
          <Row gap={space.md} style={styles.entry}>
            <Image source={MOOD_STICKERS.calm} style={{ width: 36, height: 36 }} />
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong">08:30</T>
              <T variant="small" color={colors.textMuted}>{t('c.legend.symptoms')}</T>
            </View>
          </Row>
          <View style={styles.cta}><T variant="bodyStrong" color={P.onRose}>{t('c.agenda.addNow')}</T></View>
        </View>
      ) : null}
      {id === 'p4' ? (
        <View style={{ alignItems: 'center', gap: space.sm }}>
          <View style={[styles.estimate, styles.dayEstimate]}><Icon name="clock" size={28} color={P.rose} /></View>
          <T variant="label">{t('c.estimate.title')}</T>
        </View>
      ) : null}
      {id === 'p5' ? (
        <View style={{ gap: space.md, alignSelf: 'stretch' }}>
          <T variant="bodyStrong">{t('c.checkin.title')}</T>
          <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
            {chip(t('c.checkin.gentle'))}{chip(t('c.checkin.rest'))}{chip(t('c.checkin.none'))}
          </Row>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  visual: { borderRadius: radius.lg, backgroundColor: P.blush, padding: space.xl, alignItems: 'center', justifyContent: 'center', minHeight: 130 },
  chip: { borderRadius: 999, paddingHorizontal: space.md, paddingVertical: space.xs + 2, backgroundColor: P.roseSoft },
  day: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  dayEstimate: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: P.rose },
  dot: { width: 12, height: 12, borderRadius: 6 },
  entry: { backgroundColor: colors.surface, borderRadius: radius.md, padding: space.md },
  cta: { backgroundColor: P.rose, borderRadius: radius.md, paddingVertical: space.md, alignItems: 'center' },
  estimate: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  top: { paddingHorizontal: space.xl, gap: space.xs, width: '100%', maxWidth: 560, alignSelf: 'center' },
  topButton: { minWidth: 64, minHeight: 44, justifyContent: 'center' },
});
