import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Button, T, Text } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { colors, space } from '@/theme';

/**
 * The full-screen 3·2·1 before something timed starts: a live session, or a
 * timed test. Tap anywhere to start at once. Hidden while `value` is null or 0.
 */
export function StartCountdown({ value, name, onSkip, onCancel }: { value: number | null; name: string; onSkip: () => void; onCancel: () => void }) {
  const shown = value !== null && value > 0;
  return (
    <Modal visible={shown} transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
      {/* Cancel sits beside the tap-to-start area, not inside it: two separate controls for screen readers. */}
      <View style={styles.countdownBackdrop}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr('Start now')} onPress={onSkip} style={styles.countdownTap}>
          <T variant="label" color={colors.gold}>{tr('{name} starts in', { name: tr(name) }).toUpperCase()}</T>
          <View style={styles.countdownRing}>
            <Text style={styles.countdownNumber} accessibilityLiveRegion="assertive">{value ?? ''}</Text>
          </View>
          <T variant="small" color={colors.textMuted}>{tr('Tap to start now')}</T>
        </Pressable>
        <Button label={tr('Cancel')} variant="ghost" small onPress={onCancel} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  countdownBackdrop: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', paddingBottom: space.xxxl },
  countdownTap: { alignSelf: 'stretch', flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg },
  countdownRing: { width: 220, height: 220, borderRadius: 110, borderWidth: 3, borderColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  countdownNumber: { fontSize: 112, fontWeight: '300', color: colors.gold, fontVariant: ['tabular-nums'] },
});
