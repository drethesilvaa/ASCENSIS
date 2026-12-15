import { useState, useSyncExternalStore } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { removed, tick } from '@/lib/cycleHaptics';
import { closeDialog, currentDialog, subscribeDialog, type DialogButton, type DialogButtonStyle, type DialogOptions, type DialogRequest, type PromptButton } from '@/lib/dialog';
import { trMaybe } from '@/lib/i18n';
import { colors, radius, space } from '@/theme';
import { T } from '.';

type AnyButton = { text: string; style?: DialogButtonStyle };

const feedback = (style?: DialogButtonStyle) => { if (style === 'destructive') removed(); else if (style !== 'cancel') tick(); };

function Choice({ button, onPress, sheet, primary }: { button: AnyButton; onPress: () => void; sheet?: boolean; primary?: boolean }) {
  const destructive = button.style === 'destructive';
  const color = destructive ? colors.danger : primary ? colors.textInverse : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={trMaybe(button.text)}
      onPress={onPress}
      style={({ pressed }) => [
        styles.choice,
        sheet ? { backgroundColor: colors.surfaceRaised } : primary ? { backgroundColor: colors.text } : destructive ? { backgroundColor: colors.dangerSoft } : { backgroundColor: colors.surfaceRaised },
        pressed ? { opacity: 0.8 } : null,
      ]}>
      <T variant="body" color={color} center style={{ fontWeight: '600' }}>{trMaybe(button.text)}</T>
    </Pressable>
  );
}

/** Which button the bold, filled treatment goes to: the last non-cancel, non-destructive one. */
const primaryIndex = (buttons: AnyButton[]) => {
  for (let i = buttons.length - 1; i >= 0; i--) if (!buttons[i]!.style || buttons[i]!.style === 'default') return i;
  return -1;
};

/** A centred confirmation, notice, or one-field prompt. */
export function ConfirmDialog({ request, onChoose }: { request: Extract<DialogRequest, { kind: 'alert' | 'prompt' }>; onChoose: (i: number, value: string) => void }) {
  const [value, setValue] = useState(request.kind === 'prompt' ? request.defaultValue : '');
  const buttons: AnyButton[] = request.buttons;
  // Cancel comes last on a stacked list of two or more, so the safe way out is at the bottom.
  const order = buttons.map((b, i) => i).sort((a, b) => Number(buttons[a]!.style === 'cancel') - Number(buttons[b]!.style === 'cancel'));
  const primary = primaryIndex(buttons);
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.center}>
      <View style={styles.dialog} accessibilityViewIsModal>
        <T variant="title" style={{ marginBottom: request.message ? space.sm : space.md }}>{trMaybe(request.title)}</T>
        {request.message ? (
          <ScrollView style={{ maxHeight: 260 }} contentContainerStyle={{ paddingBottom: space.md }} bounces={false}>
            <T variant="small">{trMaybe(request.message)}</T>
          </ScrollView>
        ) : null}
        {request.kind === 'prompt' ? (
          <TextInput value={value} onChangeText={setValue} autoFocus multiline maxLength={500} placeholderTextColor={colors.textFaint} style={styles.input} accessibilityLabel={trMaybe(request.title)} />
        ) : null}
        <View style={{ gap: space.sm }}>
          {order.map((i) => <Choice key={i} button={buttons[i]!} primary={i === primary} onPress={() => onChoose(i, value)} />)}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

/** A bottom sheet of choices, with Cancel apart at the bottom. */
export function ActionSheet({ request, onChoose }: { request: Extract<DialogRequest, { kind: 'menu' }>; onChoose: (i: number) => void }) {
  const insets = useSafeAreaInsets();
  const cancelAt = request.buttons.findIndex((b) => b.style === 'cancel');
  return (
    <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, space.lg) }]} accessibilityViewIsModal>
      <View style={styles.grab} />
      <T variant="title" center={false} style={{ marginBottom: request.message ? space.xs : space.md }}>{trMaybe(request.title)}</T>
      {request.message ? <T variant="small" style={{ marginBottom: space.md }}>{trMaybe(request.message)}</T> : null}
      <View style={{ gap: space.sm }}>
        {request.buttons.map((b, i) => (i === cancelAt ? null : <Choice key={i} button={b} sheet onPress={() => onChoose(i)} />))}
      </View>
      {cancelAt >= 0 ? <View style={{ marginTop: space.md }}><Choice button={request.buttons[cancelAt]!} sheet onPress={() => onChoose(cancelAt)} /></View> : null}
    </View>
  );
}

/** Draws the app's dialogs and sheets. Mounted once, in the root layout. */
export function DialogHost() {
  const request = useSyncExternalStore(subscribeDialog, currentDialog);
  // Remember the last request so the content does not vanish while the fade-out runs.
  const [shown, setShown] = useState<DialogRequest | null>(null);
  if (request && request !== shown) setShown(request);
  const active = request ?? shown;
  if (!active) return null;

  const options: DialogOptions = active.options;
  const cancelable = options.cancelable !== false;
  const choose = (i: number, value = '') => {
    const button = active.buttons[i] as DialogButton & PromptButton;
    feedback(button?.style);
    // Close first: an action that opens another dialog replaces this one without a gap.
    closeDialog();
    if (active.kind === 'prompt') (button?.onPress as PromptButton['onPress'])?.(value);
    else button?.onPress?.();
  };
  const dismiss = () => {
    if (!cancelable) return;
    closeDialog();
    if (options.onDismiss) options.onDismiss();
    else {
      const cancel = active.buttons.find((b) => b.style === 'cancel');
      if (cancel && active.kind !== 'prompt') (cancel as DialogButton).onPress?.();
    }
  };

  return (
    <Modal transparent animationType="fade" visible={!!request} onRequestClose={dismiss} statusBarTranslucent onDismiss={() => setShown(null)}>
      <View style={[styles.overlay, active.kind === 'menu' ? { justifyContent: 'flex-end' } : null]}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={trMaybe('Close')} onPress={dismiss} />
        {active.kind === 'menu'
          ? <ActionSheet key={active.title} request={active} onChoose={choose} />
          : <ConfirmDialog key={`${active.title}-${active.message ?? ''}`} request={active} onChoose={choose} />}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: colors.overlay },
  // box-none: the empty area around the dialog passes taps through to the backdrop, which closes it.
  center: { flex: 1, justifyContent: 'center', paddingHorizontal: space.xl, pointerEvents: 'box-none' },
  dialog: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.xl, width: '100%', maxWidth: 420, alignSelf: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, paddingHorizontal: space.lg, paddingTop: space.sm, width: '100%', maxWidth: 640, alignSelf: 'center' },
  grab: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.line, marginBottom: space.md },
  choice: { minHeight: 48, borderRadius: radius.md, paddingHorizontal: space.lg, paddingVertical: space.sm, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 44, maxHeight: 120, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, backgroundColor: colors.surfaceRaised, color: colors.text, paddingHorizontal: space.md, paddingVertical: space.sm, marginBottom: space.md, fontSize: 16 },
});
