import { Alert, Platform } from 'react-native';
import { type SnoozeDays, type StaffKind, useSnooze } from '@/api/staff';
import { Button } from '@/components/ui';
import { trMaybe } from '@/lib/i18n';

/**
 * Ask how long to put an item off. Android dialogs hold at most three buttons,
 * so there the three lengths are the buttons and tapping outside cancels.
 */
export function askSnooze(onPick: (days: SnoozeDays) => void) {
  const lengths = [
    { text: '1 day', onPress: () => onPick(1) },
    { text: '3 days', onPress: () => onPick(3) },
    { text: '1 week', onPress: () => onPick(7) },
  ];
  Alert.alert('Snooze', 'It leaves the queue and comes back with a notification.', Platform.OS === 'ios' ? [...lengths, { text: 'Cancel', style: 'cancel' }] : lengths, { cancelable: true });
}

/**
 * Confirm a rejection. On iOS staff can add a note for the person (Alert.prompt
 * is iOS only); on Android it is a plain confirmation.
 */
export function confirmReject(title: string, message: string, onConfirm: (note?: string) => void) {
  if (Platform.OS === 'ios') {
    Alert.prompt(trMaybe(title), trMaybe(`${message} Add an optional note.`), [
      { text: trMaybe('Cancel'), style: 'cancel' },
      { text: trMaybe('Reject'), style: 'destructive', onPress: (note?: string) => onConfirm(note?.trim() || undefined) },
    ], 'plain-text');
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Reject', style: 'destructive', onPress: () => onConfirm() },
  ]);
}

/** "Snooze" for one staff item: asks how long, then hides it from its queue. */
export function SnoozeButton({ kind, itemId, style }: { kind: StaffKind; itemId: string; style?: Parameters<typeof Button>[0]['style'] }) {
  const snooze = useSnooze();
  return <Button label="Snooze" variant="secondary" small loading={snooze.isPending && snooze.variables?.itemId === itemId} onPress={() => askSnooze((days) => snooze.mutate({ kind, itemId, days }))} style={style} />;
}
