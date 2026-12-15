import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { REPORT_CATEGORIES, useBlock, useReport, type ReportCategory } from '@/api/community';
import { useMe } from '@/api/hooks';
import { Button, Field, IconButton, ListItem, Notice, Row, T } from '@/components/ui';
import { colors, radius, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';
import { dialog } from '@/lib/dialog';

/** What a report is about: the athlete, or one of their posts or photos. */
export interface ReportTarget { userId: string; name: string; activityId?: string; photoId?: string }

const subject = (t: ReportTarget) => (t.photoId ? 'photo' : t.activityId ? 'post' : null);

/**
 * The report form: a category, optional details and "also block". After
 * sending it thanks the reporter; `onDone` gets whether they also blocked.
 */
export function ReportForm({ target, onBack, onDone }: { target: ReportTarget; onBack: () => void; onDone: (blocked: boolean) => void }) {
  const report = useReport();
  const block = useBlock();
  const [category, setCategory] = useState<ReportCategory | null>(null);
  const [details, setDetails] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(false);
  const [sent, setSent] = useState(false);
  const { name } = target;
  const thing = subject(target);

  const send = () => {
    if (!category) return;
    report.mutate({ userId: target.userId, category, details: details.trim() || undefined, activityId: target.activityId, photoId: target.photoId }, {
      onSuccess: () => {
        if (alsoBlock) block.mutate(target.userId);
        setSent(true);
      },
    });
  };

  if (sent) {
    return (
      <>
        <T variant="title">Thanks for telling us</T>
        <T variant="small" style={{ marginTop: space.xs }}>{`The Ascensis team will look at your report within 24 hours and remove anything that breaks our rules.${alsoBlock ? ` ${name} is now blocked.` : ' You can also block them from this menu.'}`}</T>
        <Button label="Done" onPress={() => onDone(alsoBlock)} style={{ marginTop: space.lg }} />
      </>
    );
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled">
      <T variant="title">{thing ? `Report this ${thing}` : `Report ${name}`}</T>
      <T variant="small" style={{ marginTop: space.xs, marginBottom: space.md }}>{`What is the problem? Reports go to the Ascensis team. ${name} is not told who reported them.`}</T>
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
          <T variant="small" color={colors.text}>{`Also block ${name}`}</T>
        </Row>
      </Pressable>
      {report.error ? <Notice tone="danger">{errorMessage(report.error)}</Notice> : null}
      <Row>
        <Button label="Back" variant="ghost" onPress={onBack} style={{ flex: 1 }} />
        <Button label="Send report" variant="danger" disabled={!category || (category === 'other' && details.trim().length === 0)} loading={report.isPending} onPress={send} style={{ flex: 1 }} />
      </Row>
    </ScrollView>
  );
}

/**
 * The "⋯" on someone else's post or photo: report it, or block its author.
 * Renders nothing on your own content.
 */
export function ContentMenu({ target, onBlocked }: { target: ReportTarget; onBlocked?: () => void }) {
  const me = useMe();
  const block = useBlock();
  const [sheet, setSheet] = useState<'menu' | 'report' | null>(null);
  const thing = subject(target) ?? 'post';
  if (!me.data || me.data.id === target.userId) return null;
  const { name } = target;

  const close = () => setSheet(null);
  const confirmBlock = () =>
    dialog.alert(trMaybe(`Block ${name}?`), trMaybe(`You will no longer see each other in Ascensis: no profile, posts, photos, friend requests or notifications. Your friendship ends. ${name} is not told. You can unblock them in Settings → Privacy.`), [
      { text: trMaybe('Cancel'), style: 'cancel' },
      { text: trMaybe('Block'), style: 'destructive', onPress: () => block.mutate(target.userId, { onSuccess: () => { close(); onBlocked?.(); } }) },
    ]);

  return (
    <>
      <IconButton name="more" label={`More options for this ${thing}`} onPress={() => setSheet('menu')} />
      <Modal transparent animationType="fade" visible={sheet !== null} onRequestClose={close} statusBarTranslucent>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.overlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel={trMaybe('Close')} />
          <View style={styles.sheet}>
            {sheet === 'menu' ? (
              <>
                {block.error ? <Notice tone="danger">{errorMessage(block.error)}</Notice> : null}
                <ListItem icon="warning" title={`Report ${thing}`} detail={`Tell us this ${thing} breaks the rules.`} destructive onPress={() => setSheet('report')} />
                <ListItem icon="lock" title={`Block ${name}`} detail="You stop seeing each other completely." destructive onPress={confirmBlock} />
                <Button label="Cancel" variant="ghost" onPress={close} style={{ marginTop: space.sm }} />
              </>
            ) : null}
            {sheet === 'report' ? <ReportForm target={target} onBack={() => setSheet('menu')} onDone={(blocked) => { close(); if (blocked) onBlocked?.(); }} /> : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space.xl, paddingBottom: space.xxl, maxHeight: '90%' },
  option: { borderWidth: 1, borderColor: colors.field, borderRadius: radius.md, padding: space.md, marginBottom: space.sm },
  optionOn: { borderColor: colors.gold, backgroundColor: colors.goldSoft },
  box: { width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, borderColor: colors.field },
  boxOn: { backgroundColor: colors.gold, borderColor: colors.gold },
});
