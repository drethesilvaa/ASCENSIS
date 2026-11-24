import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { REPORT_CATEGORIES, useBlock, useMute, useReport, useSafety, useUnmute, type ReportCategory } from '@/api/community';
import { Button, Field, IconButton, ListItem, Notice, Row, T } from '@/components/ui';
import { colors, radius, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

type Sheet = 'menu' | 'report' | 'reported' | null;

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
  const report = useReport();
  const [category, setCategory] = useState<ReportCategory | null>(null);
  const [details, setDetails] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(false);

  const close = () => { setSheet(null); setCategory(null); setDetails(''); setAlsoBlock(false); report.reset(); };

  const toggleMute = () => {
    (muted ? unmute : mute).mutate(userId, { onSuccess: close });
  };

  const confirmBlock = () =>
    Alert.alert(`Block ${name}?`, `You will no longer see each other in Ascensis: no profile, search, friend requests, rivalries or notifications. Your friendship ends. ${name} is not told. You can unblock them in Settings → Privacy.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Block', style: 'destructive', onPress: () => block.mutate(userId, { onSuccess: () => { close(); router.back(); } }) },
    ]);

  const sendReport = () => {
    if (!category) return;
    report.mutate({ userId, category, details: details.trim() || undefined }, {
      onSuccess: () => {
        if (alsoBlock) block.mutate(userId);
        setSheet('reported');
      },
    });
  };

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

            {sheet === 'report' ? (
              <ScrollView keyboardShouldPersistTaps="handled">
                <T variant="title">Report {name}</T>
                <T variant="small" style={{ marginTop: space.xs, marginBottom: space.md }}>What is the problem? Reports go to the Ascensis team. {name} is not told who reported them.</T>
                {REPORT_CATEGORIES.map((c) => (
                  <Pressable key={c.value} accessibilityRole="radio" accessibilityState={{ selected: category === c.value }} onPress={() => setCategory(c.value)} style={[styles.option, category === c.value ? styles.optionOn : null]}>
                    <T variant="bodyStrong" color={category === c.value ? colors.gold : colors.text}>{c.label}</T>
                    <T variant="tiny">{c.detail}</T>
                  </Pressable>
                ))}
                <Field label="Details (optional)" value={details} onChangeText={setDetails} maxLength={2000} multiline placeholder={trMaybe('What happened, and where?')} style={{ minHeight: 80, paddingTop: space.md, textAlignVertical: 'top' }} />
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: alsoBlock }} onPress={() => setAlsoBlock(!alsoBlock)} style={{ marginBottom: space.md }}>
                  <Row gap={space.sm}>
                    <View style={[styles.box, alsoBlock ? styles.boxOn : null]} />
                    <T variant="small" color={colors.text}>Also block {name}</T>
                  </Row>
                </Pressable>
                {report.error ? <Notice tone="danger">{errorMessage(report.error)}</Notice> : null}
                <Row>
                  <Button label="Back" variant="ghost" onPress={() => setSheet('menu')} style={{ flex: 1 }} />
                  <Button label="Send report" variant="danger" disabled={!category || (category === 'other' && details.trim().length === 0)} loading={report.isPending} onPress={sendReport} style={{ flex: 1 }} />
                </Row>
              </ScrollView>
            ) : null}

            {sheet === 'reported' ? (
              <>
                <T variant="title">Thanks for telling us</T>
                <T variant="small" style={{ marginTop: space.xs }}>The Ascensis team will look at your report.{alsoBlock ? ` ${name} is now blocked.` : ' You can also mute or block them from this menu.'}</T>
                <Button label="Done" onPress={() => { const blocked = alsoBlock; close(); if (blocked) router.back(); }} style={{ marginTop: space.lg }} />
              </>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space.xl, paddingBottom: space.xxl, maxHeight: '90%' },
  option: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: space.md, marginBottom: space.sm },
  optionOn: { borderColor: colors.gold, backgroundColor: colors.goldSoft },
  box: { width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, borderColor: colors.lineStrong },
  boxOn: { backgroundColor: colors.gold, borderColor: colors.gold },
});
