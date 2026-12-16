import { Pressable, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useMe } from '@/api/hooks';
import { Button, Card, Icon, Notice, Row, T } from '@/components/ui';
import { saved, tick } from '@/lib/cycleHaptics';
import { tr } from '@/lib/i18n';
import { sharingLevel, sharingPatch, switchedOff, type SharingLevel } from '@/lib/sharing';
import { colors, radius, space } from '@/theme';
import { dialog } from '@/lib/dialog';

const OPTIONS: { level: SharingLevel; title: string; detail: string }[] = [
  { level: 'summary', title: 'Summary', detail: 'Sport, date and duration of each session. Your journey summary has its own switch.' },
  { level: 'full', title: 'Full session', detail: 'Also distance, splits, exercises, scores, match results and photos.' },
  { level: 'maps', title: 'Full session and maps', detail: 'Also routes, with the first and last 200 m cut off, and football and rugby heat maps.' },
];

const useSaveProfile = () => useApiMutation<Record<string, unknown>>((body) => ({ path: '/me/profile', method: 'PATCH', body }));

/** The three levels as a list; choosing one saves it. */
export function SharingChoice() {
  const me = useMe();
  const save = useSaveProfile();
  // Nothing to offer until the API knows the choice.
  if (me.data?.profile.publicSessionDetails === undefined) return null;
  const profile = me.data.profile;
  const current = sharingLevel(profile);
  const off = switchedOff(profile);
  const custom = profile.publicRecentActivities && profile.publicSessionDetails !== false && off.length > 0;
  const apply = (level: SharingLevel) => { tick(); save.mutate(sharingPatch(level), { onSuccess: () => saved() }); };
  // A full level turns photos and match results on, so say so first when either is off.
  const choose = (level: SharingLevel) => {
    if (level === 'summary' || !off.length) return apply(level);
    dialog.alert(
      tr('Share more with friends?'),
      tr(off.length === 2 ? 'This also turns on sharing of your photos and match results.' : off[0] === 'photos' ? 'This also turns on sharing of your photos.' : 'This also turns on sharing of your match results.'),
      [{ text: tr('Cancel'), style: 'cancel' }, { text: tr('Share'), onPress: () => apply(level) }],
    );
  };
  return (
    <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
      {OPTIONS.map((o) => {
        const selected = current === o.level;
        return (
          <Pressable
            key={o.level}
            accessibilityRole="radio"
            accessibilityLabel={`${tr(o.title)}. ${tr(o.detail)}`}
            accessibilityState={{ checked: selected }}
            disabled={save.isPending}
            onPress={() => choose(o.level)}
            style={[styles.option, selected && styles.selected]}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T variant="bodyStrong" style={{ flex: 1 }}>{tr(o.title)}</T>
              {selected ? <Icon name="check" size={18} color={colors.gold} /> : null}
            </Row>
            <T variant="small" color={colors.textMuted}>{tr(o.detail)}</T>
          </Pressable>
        );
      })}
      {custom ? <T variant="small" color={colors.gold}>{tr(off.length === 2 ? 'Right now friends do not see your photos or match results.' : off[0] === 'photos' ? 'Right now friends do not see your photos.' : 'Right now friends do not see your match results.')}</T> : null}
      <T variant="tiny">{tr('Heart rate, effort and notes are never shared.')}</T>
      {save.error ? <Notice tone="danger">{errorMessage(save.error)}</Notice> : null}
    </View>
  );
}

/** Asked once of accounts made before the single choice existed. */
export function SharingChoiceCard() {
  const me = useMe();
  const save = useSaveProfile();
  if (!me.data?.profile.sharingPromptPending) return null;
  return (
    <Card accent={colors.gold} style={{ marginBottom: space.md, gap: space.sm }}>
      <T variant="heading">{tr('What should friends see?')}</T>
      <T variant="small">{tr('One choice for your sessions. You can change it in Settings, Privacy.')}</T>
      <SharingChoice />
      <Button label={tr('Keep what I share now')} variant="ghost" small loading={save.isPending} onPress={() => save.mutate({ sharingPromptPending: false })} />
    </Card>
  );
}

const styles = StyleSheet.create({
  option: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: space.md },
  selected: { borderColor: colors.gold, backgroundColor: colors.goldSoft },
});
