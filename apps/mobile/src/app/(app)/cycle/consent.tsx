import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useCycleSettings, useUpdateCycleSettings } from '@/api/cycle';
import { errorMessage } from '@/api/client';
import { cyclePalette as P, CycleHero } from '@/components/cycle/Blossom';
import { useCycleBlocked } from '@/components/cycle/CycleCards';
import { Async, Button, Card, Icon, Notice, Screen, T, type IconName } from '@/components/ui';
import { useT } from '@/lib/i18n';
import type { CycleKey } from '@/locales/cycle';
import { colors, space } from '@/theme';

/** Each point: icon, title, a one-line summary, and the full text one tap away. */
const POINTS: { icon: IconName; title: CycleKey; short: CycleKey; full: CycleKey }[] = [
  { icon: 'book', title: 'c.consent.storedTitle', short: 'c.consent.storedShort', full: 'c.consent.stored' },
  { icon: 'sparkle', title: 'c.consent.useTitle', short: 'c.consent.useShort', full: 'c.consent.use' },
  { icon: 'lock', title: 'c.consent.sharedTitle', short: 'c.consent.sharedShort', full: 'c.consent.shared' },
  { icon: 'close', title: 'c.consent.offTitle', short: 'c.consent.offShort', full: 'c.consent.off' },
];

/**
 * Explicit, versioned consent (GDPR Art. 9(2)(a)) before cycle tracking turns on,
 * and again when the consent text changes in what is collected or how it is used.
 * Not part of onboarding and not offered by sex: anyone can turn it on.
 *
 * Layout: the four points as scannable one-liners that expand to the full text,
 * and the decision pinned to the bottom, so it fits one screen without hiding anything.
 */
export default function CycleConsent() {
  const settings = useCycleSettings();
  const update = useUpdateCycleSettings();
  const blocked = useCycleBlocked();
  const { t } = useT();
  const s = settings.data;
  const again = s?.consent.status === 'outdated';
  const accept = () => {
    if (!s) return;
    update.mutate(
      { ...(s.enabled ? {} : { enabled: true }), consent: true, consentVersion: s.consent.currentVersion },
      { onSuccess: () => router.replace('/cycle') },
    );
  };

  if (blocked) return <Redirect href="/" />;
  return (
    <Screen
      title={t('c.consent.title')}
      back
      footer={
        s ? (
          <View>
            <T variant="tiny" color={colors.textMuted} style={{ marginBottom: space.sm }}>{t('c.consent.legal')}</T>
            {update.error ? <Notice tone="danger">{errorMessage(update.error)}</Notice> : null}
            <Button label={again ? t('c.consent.acceptAgain') : t('c.consent.accept')} onPress={accept} loading={update.isPending} style={{ backgroundColor: P.rose }} />
            <Button label={t('c.cancel')} variant="ghost" small onPress={() => router.back()} style={{ marginTop: space.xs }} />
          </View>
        ) : undefined
      }
    >
      <Async query={settings}>
        {() => (
          <>
            <CycleHero title={t('c.consent.heroTitle')} body={t('c.consent.heroBody')} />
            {again ? <Notice tone="info">{t('c.consent.again')}</Notice> : null}
            <Card accent={P.rose}>
              {POINTS.map((p, i) => <Point key={p.title} point={p} last={i === POINTS.length - 1} />)}
            </Card>
          </>
        )}
      </Async>
    </Screen>
  );
}

function Point({ point, last }: { point: (typeof POINTS)[number]; last: boolean }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${t(point.title)}. ${t(point.short)}`}
      onPress={() => setOpen((o) => !o)}
      style={{ flexDirection: 'row', gap: space.md, paddingVertical: space.sm, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.line }}
    >
      <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: P.roseSoft, alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
        <Icon name={point.icon} size={16} color={P.rose} />
      </View>
      <View style={{ flex: 1 }}>
        <T variant="bodyStrong">{t(point.title)}</T>
        <T variant="small" style={{ marginTop: 2 }}>{open ? t(point.full) : t(point.short)}</T>
      </View>
      <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }], marginTop: 6 }}>
        <Icon name="chevronDown" size={16} color={colors.textFaint} />
      </View>
    </Pressable>
  );
}

