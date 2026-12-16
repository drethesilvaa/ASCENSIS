import { Redirect } from 'expo-router';
import { View, Platform } from 'react-native';
import { useEntitlements } from '@/api/hooks';
import { INCLUDED_WITH_APP, PlanCard, PurchaseLinks } from '@/components/billing/PaidGate';
import { ProCard } from '@/components/billing/ProPaywall';
import { Card, Icon, Loading, Screen, Section, T } from '@/components/ui';
import { colors, space } from '@/theme';

/** Each phone hears only about its own store. */
const RENEWAL_NOTE = Platform.select({
  ios: 'Plans renew monthly or yearly until cancelled. You can cancel at any time in your App Store account.',
  android: 'Plans renew monthly or yearly until cancelled. You can cancel at any time in your Google Play account.',
  default: 'Plans renew monthly or yearly until cancelled. You can cancel at any time in your App Store or Google Play account.',
});

/**
 * What the app includes and what the two optional plans add. Athletes never need a
 * plan; Coach and Organisations are for people who coach or run a group.
 */
export default function Plans() {
  const entitlements = useEntitlements();
  const features = entitlements.data?.features;
  const subscribed = !!features && Object.values(features).some((f) => f?.active && f.source === 'store');

  // Reached only by a typed link while the plans are not on sale.
  if (entitlements.isLoading) return <Screen back><Loading /></Screen>;
  const proOnSale = entitlements.data?.proEnforced === true;
  const plansOnSale = entitlements.data?.enforced === true;
  if (!plansOnSale && !proOnSale) return <Redirect href="/settings" />;

  return (
    <Screen title="Plans" subtitle={proOnSale ? 'Everything that earns progress is free. Pro adds full history, custom looks and higher limits.' : 'Everything for athletes comes with the app. Two optional plans are for people who coach or run a group.'} back refreshing={entitlements.isRefetching} onRefresh={() => void entitlements.refetch()}>
      <Card style={{ marginBottom: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Icon name="mountain" size={28} color={colors.gold} />
          <View style={{ flex: 1 }}>
            <T variant="heading">Included with the app</T>
            <T variant="tiny" color={colors.textMuted}>For every athlete, no subscription</T>
          </View>
        </View>
        <View style={{ marginTop: space.sm }}>
          {INCLUDED_WITH_APP.map((item) => (
            <View key={item} style={{ flexDirection: 'row', gap: space.sm, paddingVertical: space.xs, alignItems: 'center' }}>
              <Icon name="check" size={18} color={colors.success} />
              <T variant="small" color={colors.text} style={{ flex: 1 }}>{item}</T>
            </View>
          ))}
        </View>
      </Card>

      {proOnSale ? <ProCard /> : null}

      {plansOnSale ? (
        <Section title="For coaches and organisers">
          <PlanCard feature="coach" access={features?.coach} />
          <PlanCard feature="organisations" access={features?.organisations} />
        </Section>
      ) : null}

      <Section title="Creators">
        <Card>
          <T variant="small">Creators in the Ascensis creator programme get a club for their followers, with the Organisations plan included. Followers join free with the creator’s code.</T>
        </Card>
      </Section>

      <PurchaseLinks manage={subscribed} />
      <T variant="tiny" center style={{ marginTop: space.md }}>{RENEWAL_NOTE}</T>
    </Screen>
  );
}
