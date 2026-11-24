import type { Href } from 'expo-router';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useEntitlements } from '@/api/hooks';
import type { FeatureAccess, PaidFeature } from '@/api/types';
import { Button, Card, Icon, Notice, Pill, Screen, T, type IconName } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { colors, space } from '@/theme';

export interface PlanInfo {
  title: string;
  icon: IconName;
  /** Who the plan is for, in a few words. */
  audience: string;
  perks: string[];
  /** Where a subscriber goes to use the plan. */
  home: { label: string; route: Href };
}

/**
 * Monthly price shown on the Plans screen and the paywall, e.g. '€9.99 / month'.
 * null shows "Price announced soon". Once in-app subscriptions exist, the store's
 * localised price replaces this.
 */
export const PLAN_PRICE: Record<PaidFeature, string | null> = {
  coach: null,
  organisations: null,
};

export const PAID_FEATURES: Record<PaidFeature, PlanInfo> = {
  coach: {
    title: 'Coach',
    icon: 'ruler',
    audience: 'Personal trainers, sport coaches and instructors',
    perks: [
      'Invite the athletes you coach, one discipline at a time',
      'Record their competition results as verified results',
      'Record belt and grade promotions',
      'Read the sessions your athletes choose to share with you',
      'Your athletes never pay to be coached',
    ],
    home: { label: 'Open Coaching', route: '/coaching' },
  },
  organisations: {
    title: 'Organisations',
    icon: 'banner',
    audience: 'Clubs, teams, gyms, academies, schools and companies',
    perks: [
      'Create your club, team or academy and invite members',
      'Add co-organisers to help you run it',
      'Launch challenges for the whole group and follow the totals',
      'Track members’ belts and promotions (academies)',
      'Members and co-organisers never pay: your plan covers them',
    ],
    home: { label: 'Open Organisations', route: '/organisations' },
  },
};

/** What everyone gets with the app, no plan needed. */
export const INCLUDED_WITH_APP = [
  'Log every sport, plus sleep and recovery',
  'Attributes, level, rank and athlete profile',
  'Goals, challenges, records and history',
  'Friends, leaderboards and rivalries',
  'Being coached and joining organisations',
  'Joining creator clubs with a creator’s code',
];

/**
 * Whether the user can use a paid feature. True while loading or on a network error:
 * the API enforces access anyway, so the app never locks anyone out by mistake.
 */
export function useFeatureAccess(feature: PaidFeature): boolean {
  const entitlements = useEntitlements();
  return entitlements.data?.features[feature].active ?? true;
}

/** A short label for the user's access to a plan, or null when they have none. */
export function accessLabel(access: FeatureAccess | undefined): string | null {
  if (!access?.active) return null;
  switch (access.source) {
    case 'beta': return 'Free during testing';
    case 'staff': return 'Included for staff';
    case 'comp': return access.expiresAt ? `Free until ${formatDate(access.expiresAt, false)}` : 'Included free';
    case 'store': return access.expiresAt ? `Renews ${formatDate(access.expiresAt, false)}` : 'Active';
    default: return 'Active';
  }
}

/** Shows the paywall instead of `children` when the user has no access to the feature. */
export function PaidGate({ feature, children }: { feature: PaidFeature; children: ReactNode }) {
  if (useFeatureAccess(feature)) return <>{children}</>;
  return <Paywall feature={feature} />;
}

/** One plan: who it's for, price, what it unlocks and the user's status. */
export function PlanCard({ feature, access, showHome = true }: { feature: PaidFeature; access?: FeatureAccess; showHome?: boolean }) {
  const info = PAID_FEATURES[feature];
  const price = PLAN_PRICE[feature];
  const status = accessLabel(access);
  return (
    <Card accent={colors.gold} style={{ marginBottom: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Icon name={info.icon} size={28} color={colors.gold} />
        <View style={{ flex: 1 }}>
          <T variant="heading">{info.title}</T>
          <T variant="tiny" color={colors.textMuted}>{info.audience}</T>
        </View>
        {status ? <Pill label={status} color={colors.success} icon="check" /> : null}
      </View>
      <T variant="bodyStrong" style={{ marginTop: space.md }}>{price ?? 'Monthly subscription · price announced soon'}</T>
      <View style={{ marginTop: space.sm }}>
        {info.perks.map((perk) => (
          <View key={perk} style={{ flexDirection: 'row', gap: space.sm, paddingVertical: space.xs, alignItems: 'center' }}>
            <Icon name="check" size={18} color={colors.success} />
            <T variant="small" color={colors.text} style={{ flex: 1 }}>{perk}</T>
          </View>
        ))}
      </View>
      {status ? (
        showHome ? <Button label={info.home.label} variant="secondary" small onPress={() => router.push(info.home.route)} style={{ marginTop: space.md, alignSelf: 'flex-start' }} /> : null
      ) : (
        // Replaced by the store purchase button once in-app subscriptions are set up.
        <Button label="Subscribe · coming soon" icon="lock" small disabled onPress={() => {}} style={{ marginTop: space.md, alignSelf: 'flex-start' }} />
      )}
    </Card>
  );
}

export function SubscriptionsNotice() {
  return (
    <Notice title="Subscriptions open soon">You can’t subscribe in the app yet. If you were promised access, contact support and we’ll turn it on for your account.</Notice>
  );
}

export function Paywall({ feature }: { feature: PaidFeature }) {
  const info = PAID_FEATURES[feature];
  return (
    <Screen title={`Unlock ${info.title}`} subtitle="A monthly plan for people who coach or run a group." back>
      <PlanCard feature={feature} showHome={false} />
      <SubscriptionsNotice />
      <Button label="Compare plans" variant="ghost" small onPress={() => router.push('/plans')} style={{ marginTop: space.md, alignSelf: 'center' }} />
    </Screen>
  );
}
