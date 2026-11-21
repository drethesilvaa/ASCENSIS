import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useEntitlements } from '@/api/hooks';
import type { PaidFeature } from '@/api/types';
import { Card, Icon, Notice, Screen, T, type IconName } from '@/components/ui';
import { colors, space } from '@/theme';

export const PAID_FEATURES: Record<PaidFeature, { title: string; icon: IconName; perks: string[] }> = {
  coach: {
    title: 'Coach',
    icon: 'ruler',
    perks: ['Invite the athletes you coach', 'Record verified competition results', 'Read sessions your athletes share with you', 'Your athletes never pay to be coached'],
  },
  organisations: {
    title: 'Organisations',
    icon: 'banner',
    perks: ['Run a club, team, gym, school or company', 'Invite members and organisers', 'Launch challenges for the whole organisation', 'Members and co-organisers never pay: your plan covers them'],
  },
};

/**
 * Whether the user can use a paid feature. True while loading or on a network error:
 * the API enforces access anyway, so the app never locks anyone out by mistake.
 */
export function useFeatureAccess(feature: PaidFeature): boolean {
  const entitlements = useEntitlements();
  return entitlements.data?.features[feature].active ?? true;
}

/** Shows the paywall instead of `children` when the user has no access to the feature. */
export function PaidGate({ feature, children }: { feature: PaidFeature; children: ReactNode }) {
  if (useFeatureAccess(feature)) return <>{children}</>;
  return <Paywall feature={feature} />;
}

export function Paywall({ feature }: { feature: PaidFeature }) {
  const info = PAID_FEATURES[feature];
  return (
    <Screen title={info.title} subtitle="A monthly subscription for professionals." back>
      <Card>
        <View style={{ alignItems: 'center', paddingVertical: space.md }}>
          <Icon name={info.icon} size={40} color={colors.gold} />
          <T variant="heading" center style={{ marginTop: space.md }}>Unlock {info.title}</T>
        </View>
        {info.perks.map((perk) => (
          <View key={perk} style={{ flexDirection: 'row', gap: space.sm, paddingVertical: space.xs, alignItems: 'center' }}>
            <Icon name="check" size={18} color={colors.success} />
            <T variant="small" color={colors.text} style={{ flex: 1 }}>{perk}</T>
          </View>
        ))}
      </Card>
      {/* Replaced by the store purchase button once in-app subscriptions are set up. */}
      <View style={{ marginTop: space.lg }}>
        <Notice title="Subscriptions open soon">You can’t subscribe in the app yet. If you were promised access, contact support and we’ll turn it on for your account.</Notice>
      </View>
    </Screen>
  );
}
