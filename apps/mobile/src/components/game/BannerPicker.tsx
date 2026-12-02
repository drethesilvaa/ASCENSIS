import type { ProfileBanner } from '@ascensis/engine';
import { Image, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { getActivityType } from '@ascensis/engine';
import { useSetBanner } from '@/api/hooks';
import { BANNER_NAMES, bannerForSport, PROFILE_BANNERS } from '@/components/art/banners';
import { sportHeaderArt } from '@/components/art/sportHeaders';
import { Icon, Notice, T } from '@/components/ui';
import { tr, trMaybe } from '@/lib/i18n';
import { useScreenInsets } from '@/lib/screenInsets';
import { colors, isDark, radius, space } from '@/theme';

/**
 * Pick the sport photo that heads your profile and Home. Only the photos the app ships;
 * the first tile goes back to following your main sport. A tap saves and closes.
 */
export function BannerPicker({ open, chosen, mainSport, onClose }: { open: boolean; chosen: ProfileBanner | null; mainSport: string; onClose: () => void }) {
  const insets = useScreenInsets();
  const save = useSetBanner();
  const theme = isDark ? 'dark' : 'light';
  const auto = bannerForSport(mainSport);
  const sportName = tr(getActivityType(mainSport)?.name ?? mainSport);
  const pick = (key: ProfileBanner | null) => {
    if (key === chosen) { onClose(); return; }
    save.mutate(key, { onSuccess: onClose });
  };
  const close = () => { save.reset(); onClose(); };

  return (
    <Modal visible={open} animationType="slide" presentationStyle="fullScreen" onRequestClose={close}>
      <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <T variant="title" accessibilityRole="header">Profile banner</T>
            <T variant="small">Shown at the top of your profile and Home.</T>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={tr('Close')} onPress={close} hitSlop={8} style={styles.close}>
            <Icon name="close" size={22} color={colors.text} />
          </Pressable>
        </View>
        {save.error ? <View style={{ paddingHorizontal: space.lg }}><Notice tone="danger">{save.error.message}</Notice></View> : null}
        <ScrollView contentContainerStyle={[styles.grid, { paddingBottom: insets.bottom + space.xl }]}>
          <Tile
            label={tr('Follow my main sport')}
            detail={sportName}
            source={sportHeaderArt(auto, theme)}
            selected={chosen === null}
            disabled={save.isPending}
            wide
            onPress={() => pick(null)}
          />
          {PROFILE_BANNERS.map((key) => (
            <Tile key={key} label={tr(BANNER_NAMES[key])} source={sportHeaderArt(key, theme)} selected={chosen === key} disabled={save.isPending} onPress={() => pick(key)} />
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}

function Tile({ label, detail, source, selected, disabled, wide, onPress }: { label: string; detail?: string; source: Parameters<typeof Image>[0]['source']; selected: boolean; disabled: boolean; wide?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={trMaybe(detail ? `${label}, ${detail}` : label)}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, wide ? styles.wide : null, selected ? styles.selected : null, pressed ? { opacity: 0.8 } : null]}
    >
      <Image source={source} style={wide ? styles.artWide : styles.art} resizeMode="cover" accessibilityIgnoresInvertColors />
      <View style={styles.caption}>
        <View style={{ flex: 1 }}>
          <T variant="small" color={selected ? colors.gold : colors.text} numberOfLines={2}>{label}</T>
          {detail ? <T variant="tiny" numberOfLines={1}>{detail}</T> : null}
        </View>
        {selected ? <Icon name="check" size={16} color={colors.gold} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingHorizontal: space.lg, paddingBottom: space.md },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.md, paddingHorizontal: space.lg },
  tile: { width: '48%', borderRadius: radius.md, overflow: 'hidden', borderWidth: 2, borderColor: colors.line, backgroundColor: colors.surface },
  wide: { width: '100%' },
  selected: { borderColor: colors.gold },
  art: { width: '100%', height: 72, backgroundColor: colors.surfaceSunken },
  artWide: { width: '100%', height: 96, backgroundColor: colors.surfaceSunken },
  caption: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.sm, paddingVertical: space.sm, minHeight: 48 },
});
