import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import { API_URL, errorMessage } from '@/api/client';
import { useEntitlements } from '@/api/hooks';
import type { PaidFeature } from '@/api/types';
import { Button, Card, Icon, Loading, Notice, Pill, Row, Screen, T, type IconName } from '@/components/ui';
import { buy, plansFor, purchasesAvailable, restore } from '@/services/purchases';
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
  const plans = useQuery({ queryKey: ['plans', feature], queryFn: () => plansFor(feature), enabled: purchasesAvailable(), staleTime: 5 * 60_000 });
  const [selected, setSelected] = useState<'month' | 'year'>('year');
  const [busy, setBusy] = useState<'buy' | 'restore' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const list = plans.data ?? [];
  const plan = list.find((p) => p.period === selected) ?? list[0];
  const monthly = list.find((p) => p.period === 'month');
  const yearly = list.find((p) => p.period === 'year');
  const saving = monthly && yearly ? Math.round((1 - yearly.pkg.product.price / (monthly.pkg.product.price * 12)) * 100) : 0;
  const store = Platform.OS === 'ios' ? 'Apple ID' : 'Google Play account';

  const subscribe = async () => {
    if (!plan) return;
    setBusy('buy'); setError(null); setMessage(null);
    try {
      await buy(plan);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  const restoreAccess = async () => {
    setBusy('restore'); setError(null); setMessage(null);
    try {
      const summary = await restore();
      if (!summary.features[feature].active) setMessage(`No active ${info.title} subscription was found for this ${store}.`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen title={info.title} subtitle="A subscription for professionals." back>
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

      {plans.isLoading ? (
        <View style={{ marginTop: space.lg }}><Loading label="Loading plans…" /></View>
      ) : !plan ? (
        <View style={{ marginTop: space.lg }}>
          <Notice title="Subscriptions aren’t available right now">Try again later. If you were promised access, contact support and we’ll turn it on for your account.</Notice>
        </View>
      ) : (
        <View style={{ marginTop: space.lg, gap: space.sm }}>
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
            loading={busy === 'buy'}
            disabled={busy !== null}
            style={{ marginTop: space.sm }}
          />
          <T variant="tiny" center color={colors.textMuted}>
            {plan.trial ? `Free for the trial, then ${plan.price} per ${plan.period}. ` : `${plan.price} per ${plan.period}. `}
            Payment is charged to your {store}{plan.trial ? ' when the trial ends' : ' when you confirm'}. The subscription renews automatically unless you cancel it at least 24 hours before the end of the current period. You can manage or cancel it in your {store} settings.
          </T>
        </View>
      )}

      {error ? <View style={{ marginTop: space.md }}><Notice tone="danger">{error}</Notice></View> : null}
      {message ? <View style={{ marginTop: space.md }}><Notice>{message}</Notice></View> : null}

      <Row style={{ justifyContent: 'center', marginTop: space.lg, flexWrap: 'wrap' }} gap={space.lg}>
        {purchasesAvailable() ? <Button small variant="ghost" label="Restore purchases" loading={busy === 'restore'} disabled={busy !== null} onPress={() => void restoreAccess()} /> : null}
        <Button small variant="ghost" label="Terms of use" onPress={() => void Linking.openURL(`${API_URL}/terms`)} />
        <Button small variant="ghost" label="Privacy policy" onPress={() => void Linking.openURL(`${API_URL}/privacy`)} />
      </Row>
    </Screen>
  );
}
