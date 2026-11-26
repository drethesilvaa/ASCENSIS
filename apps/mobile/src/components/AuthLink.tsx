import { Pressable } from 'react-native';
import { T } from '@/components/ui';
import { trMaybe } from '@/lib/i18n';
import { colors, space } from '@/theme';

/** A centred text link for the sign-in screens: a quiet lead-in and a strong action word, one tap target. */
export function AuthLink({ lead, action, onPress }: { lead: string; action: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(action)} hitSlop={8} onPress={onPress} style={{ alignSelf: 'center', paddingVertical: space.md }}>
      <T variant="body" color={colors.textMuted}>
        <T variant="body" color={colors.textMuted}>{lead}</T>{' '}
        <T variant="bodyStrong" color={colors.text}>{action}</T>
      </T>
    </Pressable>
  );
}
