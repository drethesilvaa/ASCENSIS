import { Redirect } from 'expo-router';
import { useEntitlements } from '@/api/hooks';
import { ProPaywall } from '@/components/billing/ProPaywall';
import { Loading, Screen } from '@/components/ui';
import { useT } from '@/lib/i18n';

/** The Ascensis Pro paywall. Reached only while Pro is on sale; otherwise back to Settings. */
export default function Pro() {
  const { t } = useT();
  const entitlements = useEntitlements();
  if (entitlements.isLoading) return <Screen back><Loading /></Screen>;
  if (entitlements.data?.proEnforced !== true) return <Redirect href="/settings" />;
  return (
    <Screen title={t('pro.card.title')} back refreshing={entitlements.isRefetching} onRefresh={() => void entitlements.refetch()}>
      <ProPaywall />
    </Screen>
  );
}
