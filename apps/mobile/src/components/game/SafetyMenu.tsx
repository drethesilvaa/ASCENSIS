import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useBlock, useMute, useSafety, useUnmute } from '@/api/community';
import { Button, IconButton, ListItem, Notice, T } from '@/components/ui';
import { ReportForm } from './ReportContent';
import { colors, radius, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';
import { dialog } from '@/lib/dialog';

type Sheet = 'menu' | 'report' | null;

/**
 * The "⋯" button on another athlete's profile: mute, block or report them.
 * None of these is ever shown to the other person.
 */
export function SafetyMenu({ userId, name }: { userId: string; name: string }) {
  const [sheet, setSheet] = useState<Sheet>(null);
  const safety = useSafety();
  const muted = safety.data?.muted.some((m) => m.userId === userId) ?? false;
  const mute = useMute();
  const unmute = useUnmute();
  const block = useBlock();
  const close = () => setSheet(null);

  const toggleMute = () => {
    (muted ? unmute : mute).mutate(userId, { onSuccess: close });
  };

  const confirmBlock = () =>
    dialog.alert(`Block ${name}?`, `You will no longer see each other in Ascensis: no profile, search, friend requests, rivalries or notifications. Your friendship ends. ${name} is not told. You can unblock them in Settings → Privacy.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Block', style: 'destructive', onPress: () => block.mutate(userId, { onSuccess: () => { close(); router.back(); } }) },
    ]);

  return (
    <>
      <IconButton name="more" label={`More options for ${name}`} onPress={() => setSheet('menu')} />
      <Modal transparent animationType="fade" visible={sheet !== null} onRequestClose={close} statusBarTranslucent>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.overlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel={trMaybe('Close')} />
          <View style={styles.sheet}>
            {sheet === 'menu' ? (
              <>
                <T variant="title" style={{ marginBottom: space.sm }}>{name}</T>
                {(mute.error ?? unmute.error ?? block.error) ? <Notice tone="danger">{errorMessage(mute.error ?? unmute.error ?? block.error)}</Notice> : null}
                <ListItem icon="bell" title={muted ? 'Unmute' : 'Mute'} detail={muted ? 'Get their notifications again.' : 'Stop notifications from them. Nothing else changes.'} onPress={toggleMute} />
                <ListItem icon="lock" title="Block" detail="You stop seeing each other completely." destructive onPress={confirmBlock} />
                <ListItem icon="warning" title="Report" detail="Tell us about a problem with this athlete." destructive onPress={() => setSheet('report')} />
                <Button label="Cancel" variant="ghost" onPress={close} style={{ marginTop: space.sm }} />
              </>
            ) : null}

            {sheet === 'report' ? <ReportForm target={{ userId, name }} onBack={() => setSheet('menu')} onDone={(blocked) => { close(); if (blocked) router.back(); }} /> : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space.xl, paddingBottom: space.xxl, maxHeight: '90%' },
});
