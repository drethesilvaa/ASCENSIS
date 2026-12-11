import { Linking, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Glow, Icon, IconButton, Row, T } from '@/components/ui';
import { tr } from '@/lib/i18n';
import type { UpdateState } from '@/lib/appUpdate';
import { colors, radius, space } from '@/theme';

const openStore = (url: string) => void Linking.openURL(url).catch(() => undefined);

/** Full screen shown instead of the app when this build is no longer supported. */
export function UpdateRequiredScreen({ storeUrl }: { storeUrl: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: space.xl }}>
      <Glow />
      <Icon name="download" size={40} color={colors.gold} />
      <T variant="title" center style={{ marginTop: space.lg }}>Update Ascensis</T>
      <T variant="small" center style={{ marginTop: space.sm, maxWidth: 300 }}>This version is no longer supported. Update from the store to keep training. Your progress is safe.</T>
      <Button label="Update now" icon="download" onPress={() => openStore(storeUrl)} style={{ marginTop: space.xl }} />
    </View>
  );
}

/** Dismissible card at the bottom when a newer store build is out. Dismissing hides it until the next version. */
export function UpdateAvailableCard({ state, onDismiss }: { state: Extract<UpdateState, { kind: 'available' }>; onDismiss: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + space.md, paddingHorizontal: space.md }}>
      <View style={{ backgroundColor: colors.surfaceRaised, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, padding: space.md }}>
        <Row align="flex-start">
          <Icon name="download" size={22} color={colors.gold} />
          <View style={{ flex: 1 }}>
            <T variant="body">New version available</T>
            <T variant="small" style={{ marginTop: 2 }}>{tr('Ascensis {version} is ready to install.', { version: state.version })}</T>
          </View>
          <IconButton name="close" label="Not now" onPress={onDismiss} />
        </Row>
        <Button small label="Update" icon="download" onPress={() => openStore(state.storeUrl)} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} />
      </View>
    </View>
  );
}
