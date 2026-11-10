import { router } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '@/components/ui';
import { colors, space } from '@/theme';

const TABS: Record<string, { label: string; icon: IconName }> = {
  index: { label: 'Home', icon: 'home' },
  quests: { label: 'Quests', icon: 'scroll' },
  realm: { label: 'Realm', icon: 'banner' },
  character: { label: 'Character', icon: 'helm' },
};

export const TAB_BAR_HEIGHT = 64;

/**
 * Four destinations and, in the middle, the one action the app exists for:
 * logging what you just did. It is always one tap away.
 */
function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const item = (routeName: string) => {
    const index = state.routes.findIndex((r) => r.name === routeName);
    const route = state.routes[index];
    const tab = TABS[routeName];
    if (!route || !tab) return null;
    const focused = state.index === index;
    return (
      <Pressable
        key={route.key}
        accessibilityRole="tab"
        accessibilityLabel={tab.label}
        accessibilityState={{ selected: focused }}
        onPress={() => navigateToTab(route.key)}
        style={styles.tab}>
        <Icon name={tab.icon} size={22} color={focused ? colors.gold : colors.textFaint} />
        <Text style={[styles.label, focused ? { color: colors.gold } : null]}>{tab.label}</Text>
      </Pressable>
    );
  };

  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom, height: TAB_BAR_HEIGHT + insets.bottom }]}>
      {item('index')}
      {item('quests')}
      <View style={styles.tab}>
        <Pressable accessibilityRole="button" accessibilityLabel="Log an activity" onPress={() => router.push('/log')} style={({ pressed }) => [styles.log, pressed ? { transform: [{ scale: 0.95 }] } : null]}>
          <Icon name="plus" size={26} color={colors.textInverse} strokeWidth={2.2} />
        </Pressable>
      </View>
      {item('realm')}
      {item('character')}
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="quests" />
      <Tabs.Screen name="realm" />
      <Tabs.Screen name="character" />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', backgroundColor: colors.bgDeep, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingHorizontal: space.sm },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 48 },
  label: { fontSize: 10, fontWeight: '600', letterSpacing: 0.4, color: colors.textFaint },
  log: { width: 54, height: 54, borderRadius: 27, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center', marginTop: -18, borderWidth: 3, borderColor: colors.bgDeep },
});
