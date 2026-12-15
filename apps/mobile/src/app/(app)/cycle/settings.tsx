import { CYCLE_CONTEXTS } from '@ascensis/engine';
import { Redirect, router } from 'expo-router';
import { Platform, View } from 'react-native';
import { useCycleSettings, useUpdateCycleSettings, useWipeCycle } from '@/api/cycle';
import { errorMessage } from '@/api/client';
import { cyclePalette as P } from '@/components/cycle/Blossom';
import { confirmTurnOff, useCycleBlocked } from '@/components/cycle/CycleCards';
import { Async, Card, Chip, ListItem, Notice, Screen, T, Toggle } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { cancelCycleReminders } from '@/services/cycleReminders';
import { space } from '@/theme';
import { dialog } from '@/lib/dialog';

/** Cycle settings, kept off the calendar so that screen stays about the month. */
export default function CycleSettingsScreen() {
  const settings = useCycleSettings();
  const update = useUpdateCycleSettings();
  const wipe = useWipeCycle();
  const blocked = useCycleBlocked();
  const { t } = useT();
  const error = update.error ?? wipe.error;
  // Back past the calendar too: with the feature off or wiped there is nothing left to show there.
  const leave = () => (router.canDismiss() ? router.dismissAll() : router.replace('/'));

  const turnOff = () => confirmTurnOff(t, (change, after) => update.mutate(change, { onSuccess: () => { after(); leave(); } }));
  const deleteAll = () => {
    const go = () => wipe.mutate(undefined, { onSuccess: () => { void cancelCycleReminders(); leave(); } });
    if (Platform.OS === 'web') {
      if (globalThis.confirm?.(t('c.deleteAllConfirm'))) go();
      return;
    }
    dialog.alert(t('c.deleteAll'), t('c.deleteAllConfirm'), [
      { text: t('c.cancel'), style: 'cancel' },
      { text: t('c.delete'), style: 'destructive', onPress: go },
    ]);
  };

  if (blocked) return <Redirect href="/" />;
  return (
    <Screen title={t('c.settingsLabel')} back>
      <Async query={settings}>
        {(s) => (
          <>
            {error ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
            <Card>
              <T variant="label" style={{ marginBottom: space.sm }}>{t('c.context')}</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
                {CYCLE_CONTEXTS.map((c) => (
                  <Chip
                    key={c}
                    label={t(`c.context.${c}`)}
                    selected={s.context === c}
                    color={P.rose}
                    onPress={() => update.mutate({ context: c }, { onSuccess: () => { if (c !== 'none') void cancelCycleReminders(); } })}
                  />
                ))}
              </View>
              <T variant="tiny" style={{ marginTop: space.sm }}>{t('c.contextNote')}</T>
              {s.context === 'none' ? (
                <View style={{ marginTop: space.md }}>
                  <Toggle label={t('c.reminders')} description={t('c.remindersDetail')} value={s.remindersOn} onChange={(v) => update.mutate({ remindersOn: v }, { onSuccess: () => { if (!v) void cancelCycleReminders(); } })} />
                </View>
              ) : null}
            </Card>
            <Card style={{ marginTop: space.md }}>
              <ListItem icon="close" title={t('c.turnOff')} onPress={turnOff} />
              <ListItem icon="trash" title={t('c.deleteAll')} onPress={deleteAll} destructive />
            </Card>
          </>
        )}
      </Async>
    </Screen>
  );
}
