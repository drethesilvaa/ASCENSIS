import { router } from 'expo-router';
import { View } from 'react-native';
import { useCycleSettings, useUpdateCycleSettings } from '@/api/cycle';
import { errorMessage } from '@/api/client';
import { Async, Button, Card, Notice, Screen, T } from '@/components/ui';
import { useT } from '@/lib/i18n';
import type { CycleKey } from '@/locales/cycle';
import { colors, space } from '@/theme';

const SECTIONS: [CycleKey, CycleKey][] = [
  ['c.consent.storedTitle', 'c.consent.stored'],
  ['c.consent.useTitle', 'c.consent.use'],
  ['c.consent.sharedTitle', 'c.consent.shared'],
  ['c.consent.offTitle', 'c.consent.off'],
];

/**
 * Explicit, versioned consent (GDPR Art. 9(2)(a)) before cycle tracking turns on,
 * and again when the consent text changes in what is collected or how it is used.
 * Not part of onboarding and not offered by sex: anyone can turn it on.
 */
export default function CycleConsent() {
  const settings = useCycleSettings();
  const update = useUpdateCycleSettings();
  const { t } = useT();

  return (
    <Screen title={t('c.consent.title')} back>
      <Async query={settings}>
        {(s) => {
          const again = s.consent.status === 'outdated';
          const accept = () =>
            update.mutate(
              { ...(s.enabled ? {} : { enabled: true }), consent: true, consentVersion: s.consent.currentVersion },
              { onSuccess: () => router.replace('/cycle') },
            );
          return (
            <>
              {again ? <Notice tone="info">{t('c.consent.again')}</Notice> : null}
              <T variant="body" style={{ marginBottom: space.md }}>{t('c.consent.intro')}</T>
              {SECTIONS.map(([title, body]) => (
                <Card key={title} style={{ marginBottom: space.sm }}>
                  <T variant="bodyStrong">{t(title)}</T>
                  <T variant="small" style={{ marginTop: space.xs }}>{t(body)}</T>
                </Card>
              ))}
              <View style={{ marginTop: space.md }}>
                <T variant="tiny" color={colors.textMuted}>{t('c.consent.legal')}</T>
              </View>
              {update.error ? <Notice tone="danger">{errorMessage(update.error)}</Notice> : null}
              <Button label={again ? t('c.consent.acceptAgain') : t('c.consent.accept')} onPress={accept} loading={update.isPending} style={{ marginTop: space.lg }} />
              <Button label={t('c.cancel')} variant="ghost" onPress={() => router.back()} style={{ marginTop: space.sm }} />
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
