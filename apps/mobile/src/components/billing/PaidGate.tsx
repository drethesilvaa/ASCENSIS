import { useQuery } from '@tanstack/react-query';
import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import { API_URL, errorMessage } from '@/api/client';
import { useEntitlements } from '@/api/hooks';
import type { FeatureAccess, PaidFeature, ProfessionalFeature } from '@/api/types';
import { Button, Card, Icon, Loading, Notice, Pill, Row, Screen, T, type IconName } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { buy, manageSubscriptions, plansFor, purchasesAvailable, restore } from '@/services/purchases';
import { colors, space } from '@/theme';
import { getLocale } from '@/lib/i18n';

export interface PlanInfo {
  title: string;
  icon: IconName;
  /** Who the plan is for, in a few words. */
  audience: string;
  perks: string[];
  /** Where a subscriber goes to use the plan. */
  home: { label: string; route: Href };
}

export const PAID_FEATURES: Record<ProfessionalFeature, PlanInfo> = {
  coach: {
    title: 'Coach',
    icon: 'ruler',
    audience: 'Personal trainers, sport coaches and instructors',
    perks: [
      'Invite the athletes you coach, one discipline at a time',
      'Send run, strength and hybrid workouts, and see how they went',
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
  return entitlements.data?.features[feature]?.active ?? true;
}

/**
 * Whether the plans are on sale in the stores. While they are not, the app shows no plans,
 * prices or "coming soon" (App Review rejects those). Unknown means no.
 */
export function usePlansOnSale(): boolean {
  return useEntitlements().data?.enforced === true;
}

/** A short label for the user's access to a plan, or null when they have none. */
export function accessLabel(access: FeatureAccess | undefined): string | null {
  if (!access?.active) return null;
  switch (access.source) {
    case 'beta': return 'Included for now';
    case 'staff': return 'Included for staff';
    case 'comp': return access.expiresAt ? `Free until ${formatDate(access.expiresAt, false)}` : 'Included free';
    case 'store': return access.expiresAt ? `Renews ${formatDate(access.expiresAt, false)}` : 'Active';
    default: return 'Active';
  }
}

/** Shows the paywall instead of `children` when the user has no access to the feature. */
export function PaidGate({ feature, children }: { feature: ProfessionalFeature; children: ReactNode }) {
  if (useFeatureAccess(feature)) return <>{children}</>;
  return <Paywall feature={feature} />;
}

/** The store's plans for a feature, in the user's local currency. */
export function usePlans(feature: PaidFeature) {
  return useQuery({ queryKey: ['plans', feature], queryFn: () => plansFor(feature), enabled: purchasesAvailable(), staleTime: 5 * 60_000 });
}

/** One plan: who it's for, price, what it unlocks, the user's status and how to subscribe. */
export function PlanCard({ feature, access, showHome = true, picker = false }: { feature: ProfessionalFeature; access?: FeatureAccess; showHome?: boolean; picker?: boolean }) {
  const info = PAID_FEATURES[feature];
  const status = accessLabel(access);
  const plans = usePlans(feature);
  const [open, setOpen] = useState(picker);
  const cheapest = plans.data?.find((p) => p.period === 'month') ?? plans.data?.[0];
  const soon = !status && !!access?.comingSoon;
  const price = soon ? 'Coming soon' : cheapest ? `From ${cheapest.price} / ${cheapest.period}${cheapest.trial ? ` · ${cheapest.trial}` : ''}` : 'Monthly or yearly subscription';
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
      {status ? null : <T variant="bodyStrong" style={{ marginTop: space.md }}>{price}</T>}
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
      ) : soon ? (
        <View style={{ marginTop: space.md }}>
          <Notice title="This plan is coming soon">You’ll be able to subscribe here very soon. If you were promised early access, contact support and we’ll turn it on for your account.</Notice>
        </View>
      ) : open ? (
        <PlanPicker feature={feature} />
      ) : (
        <Button label="Subscribe" icon="star" small onPress={() => setOpen(true)} style={{ marginTop: space.md, alignSelf: 'flex-start' }} />
      )}
    </Card>
  );
}

/** Monthly / yearly choice, the buy button and the renewal terms Apple and Google require. */
function PlanPicker({ feature }: { feature: ProfessionalFeature }) {
  const plans = usePlans(feature);
  const [selected, setSelected] = useState<'month' | 'year'>('year');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const list = (plans.data ?? []).filter((p): p is typeof p & { period: 'month' | 'year' } => p.period !== 'lifetime');
  const plan = list.find((p) => p.period === selected) ?? list[0];
  const monthly = list.find((p) => p.period === 'month');
  const yearly = list.find((p) => p.period === 'year');
  const saving = monthly && yearly ? Math.round((1 - yearly.pkg.product.price / (monthly.pkg.product.price * 12)) * 100) : 0;
  const store = Platform.OS === 'ios' ? 'Apple ID' : 'Google Play account';

  const subscribe = async () => {
    if (!plan) return;
    setBusy(true); setError(null);
    try {
      await buy(plan);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (plans.isLoading) return <View style={{ marginTop: space.md }}><Loading label="Loading plans…" /></View>;
  if (!plan) {
    return (
      <View style={{ marginTop: space.md }}>
        <Notice title="Subscriptions aren’t available right now">Try again later. If you were promised access, contact support and we’ll turn it on for your account.</Notice>
      </View>
    );
  }
  return (
    <View style={{ marginTop: space.md, gap: space.sm }}>
      {list.map((p) => {
        const on = p === plan;
        return (
          <Pressable
            key={p.period}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => setSelected(p.period)}
            style={{ borderWidth: on ? 2 : 1, borderColor: on ? colors.gold : colors.line, borderRadius: 14, padding: space.md, backgroundColor: colors.surface }}
          >
            <Row>
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong">{p.period === 'year' ? 'Yearly' : 'Monthly'}</T>
                <T variant="small">{p.price} per {p.period}{p.trial ? ` · ${p.trial}` : ''}</T>
              </View>
              {p.period === 'year' && saving > 0 ? <Pill label={`Save ${saving}%`} color={colors.gold} /> : null}
            </Row>
          </Pressable>
        );
      })}
      <Button
        label={plan.trial ? `Start ${plan.trial}` : `Subscribe for ${plan.price}/${plan.period}`}
        onPress={() => void subscribe()}
        loading={busy}
        disabled={busy}
        style={{ marginTop: space.sm }}
      />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <T variant="tiny" center color={colors.textMuted}>
        {plan.trial ? `Free for the trial, then ${plan.price} per ${plan.period}. ` : `${plan.price} per ${plan.period}. `}
        Payment is charged to your {store}{plan.trial ? ' when the trial ends' : ' when you confirm'}. The subscription renews automatically unless you cancel it at least 24 hours before the end of the current period. You can manage or cancel it in your {store} settings.
      </T>
    </View>
  );
}

/** Restore purchases (required by Apple), manage subscriptions, terms and privacy. */
export function PurchaseLinks({ manage = false }: { manage?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'info' | 'danger'; text: string } | null>(null);
  const store = Platform.OS === 'ios' ? 'Apple ID' : 'Google Play account';
  const available = purchasesAvailable();

  const restoreAccess = async () => {
    setBusy(true); setMessage(null);
    try {
      const summary = await restore();
      const restored = Object.values(summary.features).some((f) => f.active && f.source === 'store');
      setMessage(restored ? { tone: 'info', text: 'Your subscription is restored.' } : { tone: 'info', text: `No active subscription was found for this ${store}.` });
    } catch (e) {
      setMessage({ tone: 'danger', text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ marginTop: space.lg }}>
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      <Row style={{ justifyContent: 'center', marginTop: space.sm, flexWrap: 'wrap' }} gap={space.md}>
        {available ? <Button small variant="ghost" label="Restore purchases" loading={busy} disabled={busy} onPress={() => void restoreAccess()} /> : null}
        {available && manage ? <Button small variant="ghost" label="Manage subscriptions" onPress={() => void manageSubscriptions()} /> : null}
        <Button small variant="ghost" label="Terms of use" onPress={() => void Linking.openURL(`${API_URL}/terms${getLocale() === 'pt' ? '?lang=pt' : ''}`)} />
        <Button small variant="ghost" label="Privacy policy" onPress={() => void Linking.openURL(`${API_URL}/privacy${getLocale() === 'pt' ? '?lang=pt' : ''}`)} />
      </Row>
    </View>
  );
}

export function Paywall({ feature }: { feature: ProfessionalFeature }) {
  const info = PAID_FEATURES[feature];
  if (!usePlansOnSale()) {
    return (
      <Screen title={info.title} back>
        <Notice title="Not available">This isn’t available on your account.</Notice>
      </Screen>
    );
  }
  return (
    <Screen title={`Unlock ${info.title}`} subtitle="A plan for people who coach or run a group." back>
      <PlanCard feature={feature} showHome={false} picker />
      <PurchaseLinks />
      <Button label="Compare plans" variant="ghost" small onPress={() => router.push('/plans')} style={{ marginTop: space.md, alignSelf: 'center' }} />
    </Screen>
  );
}
