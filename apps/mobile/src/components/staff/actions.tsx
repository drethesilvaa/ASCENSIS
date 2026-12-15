import { type SnoozeDays, type StaffKind, useSnooze } from '@/api/staff';
import { Button } from '@/components/ui';
import { dialog } from '@/lib/dialog';

/** Ask how long to put an item off. */
export function askSnooze(onPick: (days: SnoozeDays) => void) {
  const lengths = [
    { text: '1 day', onPress: () => onPick(1) },
    { text: '3 days', onPress: () => onPick(3) },
    { text: '1 week', onPress: () => onPick(7) },
  ];
  dialog.menu('Snooze', 'It leaves the queue and comes back with a notification.', [...lengths, { text: 'Cancel', style: 'cancel' }]);
}

/** Confirm a rejection, with an optional note for the person. */
export function confirmReject(title: string, message: string, onConfirm: (note?: string) => void) {
  dialog.prompt(title, `${message} Add an optional note.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Reject', style: 'destructive', onPress: (note) => onConfirm(note.trim() || undefined) },
  ]);
}

/** "Snooze" for one staff item: asks how long, then hides it from its queue. */
export function SnoozeButton({ kind, itemId, style }: { kind: StaffKind; itemId: string; style?: Parameters<typeof Button>[0]['style'] }) {
  const snooze = useSnooze();
  return <Button label="Snooze" variant="secondary" small loading={snooze.isPending && snooze.variables?.itemId === itemId} onPress={() => askSnooze((days) => snooze.mutate({ kind, itemId, days }))} style={style} />;
}
