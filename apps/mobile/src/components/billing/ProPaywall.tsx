import { router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { API_URL, errorMessage } from '@/api/client';
import { useEntitlements } from '@/api/hooks';
import type { Entitlements, FeatureAccess } from '@/api/types';
import { Button, Card, Icon, Loading, Notice, Pill, Row, T } from '@/components/ui';
import { saved, tick } from '@/lib/cycleHaptics';
import { formatDate } from '@/lib/format';
import { getLocale, useT } from '@/lib/i18n';
import { buy, manageSubscriptions, purchasesAvailable, restore, type Plan } from '@/services/purchases';
import { colors, space } from '@/theme';
import { usePlans } from './PaidGate';

/**
 * Ascensis Pro: the athlete subscription (monthly, yearly) and the Lifetime unlock
 * (docs/plan/pro-and-lifetime.md). The API decides access; every price on screen is
 * the store's own price string, never a number typed in the app.
 */

/** The user's Pro access, or undefined while loading / from an older API. */
export function useProAccess(): FeatureAccess | undefined {
  return useEntitlements().data?.features.pro;
}

/**
 * Whether the user has Pro. True while loading, on a network error and on APIs without Pro:
 * the API enforces limits anyway, so the app never locks anyone out by mistake.
 */
export function useHasPro(): boolean {
  return useProAccess()?.active ?? true;
}

/** Whether Pro is on sale. While it isn't, the app shows no Pro prices or paywall (App Review). */
export function useProOnSale(): boolean {
  return useEntitlements().data?.proEnforced === true;
}

/** Status line for the user's Pro, or null without it. */
export function proStatusLabel(t: ReturnType<typeof useT>['t'], access: FeatureAccess | undefined): string | null {
  if (!access?.active || access.source === 'open') return null;
  if (access.lifetime) return t('pro.card.lifetime');
  const date = access.expiresAt ? formatDate(access.expiresAt, false) : null;
  switch (access.source) {
    case 'staff': return t('pro.card.staff');
    case 'plan': return t('pro.card.plan');
    case 'comp': return date ? t('pro.card.comp', { date }) : t('pro.card.compForever');
    case 'store': return date ? t('pro.card.renews', { date }) : t('pro.card.lifetime');
    default: return date ? t('pro.card.until', { date }) : null;
  }
}

/** Shows `children` with Pro, otherwise a short locked card that opens the paywall. */
export function ProGate({ children, preview }: { children: ReactNode; preview?: ReactNode }) {
  const { t } = useT();
  if (useHasPro()) return <>{children}</>;
  return (
    <View>
      {preview}
      <Card accent={colors.gold} style={{ marginTop: space.md }}>
        <Row gap={space.sm}>
          <Icon name="star" size={22} color={colors.gold} />
          <T variant="bodyStrong" style={{ flex: 1 }}>{t('pro.locked.title')}</T>
        </Row>
        <Button label={t('pro.locked.cta')} icon="star" small onPress={() => router.push('/pro')} style={{ marginTop: space.md, alignSelf: 'flex-start' }} />
      </Card>
    </View>
  );
}

/** Store price formatted in the product's currency, for the smaller per-month line. */
function money(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(getLocale() === 'pt' ? 'pt-PT' : 'en-GB', { style: 'currency', currency }).format(amount);
  } catch {
    return amount.toFixed(2);
  }
}

const BENEFITS = [
  { icon: 'mountain', title: 'pro.benefit.history.title', body: 'pro.benefit.history.body' },
  { icon: 'star', title: 'pro.benefit.look.title', body: 'pro.benefit.look.body' },
  { icon: 'check', title: 'pro.benefit.room.title', body: 'pro.benefit.room.body' },
] as const;

/** The full Pro paywall: value, the three choices, buy, restore, manage, legal. */
export function ProPaywall() {
  const { t } = useT();
  const entitlements = useEntitlements();
  const access = entitlements.data?.features.pro;
  const plans = usePlans('pro');
  const [selected, setSelected] = useState<Plan['period']>('year');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'info' | 'danger'; text: string } | null>(null);

  const list = plans.data ?? [];
  const monthly = list.find((p) => p.period === 'month');
  const yearly = list.find((p) => p.period === 'year');
  const lifetime = list.find((p) => p.period === 'lifetime');
  const plan = list.find((p) => p.period === selected) ?? yearly ?? list[0];
  const owned = !!access?.lifetime;
  const founder = !!entitlements.data?.founderLifetimeUntil;
  const saving = monthly && yearly ? Math.round((1 - yearly.pkg.product.price / (monthly.pkg.product.price * 12)) * 100) : 0;
  const status = proStatusLabel(t, access);

  const purchase = async () => {
    if (!plan) return;
    setBusy(true); setMessage(null);
    try {
      const outcome = await buy(plan);
      if (outcome === 'purchased') {
        saved();
        if (plan.period === 'lifetime' && access?.storeSubscription) setMessage({ tone: 'info', text: t('pro.lifetime.thanks') });
        else router.back();
      }
    } catch (e) {
      setMessage({ tone: 'danger', text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  const restoreAll = async () => {
    setBusy(true); setMessage(null);
    try {
      const summary: Entitlements = await restore();
      const found = Object.values(summary.features).some((f) => f?.active && f.source === 'store');
      if (found) saved();
      setMessage({ tone: 'info', text: t(found ? 'pro.restored' : 'pro.nothingToRestore') });
    } catch (e) {
      setMessage({ tone: 'danger', text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  const choose = (p: Plan) => {
    if (p.period === 'lifetime' && owned) return;
    tick();
    setSelected(p.period);
  };

  const card = (p: Plan) => {
    const on = p === plan;
    const isLifetime = p.period === 'lifetime';
    const name = p.period === 'year' ? t('pro.yearly.name') : p.period === 'month' ? t('pro.monthly.name') : founder ? t('pro.lifetime.nameFounder') : t('pro.lifetime.name');
    const price = p.period === 'year' ? t('pro.yearly.price', { price: p.price }) : p.period === 'month' ? t('pro.monthly.price', { price: p.price }) : p.price;
    const trial = p.trialDays ? t('pro.trial.days', { n: p.trialDays }) : null;
    const billing = p.period === 'year'
      ? (trial ? t('pro.yearly.trial', { trial, price: p.price }) : t('pro.yearly.noTrial', { price: p.price }))
      : p.period === 'month'
        ? (trial ? t('pro.monthly.trial', { trial, price: p.price }) : t('pro.monthly.noTrial', { price: p.price }))
        : t('pro.lifetime.billing');
    return (
      <Pressable
        key={p.period}
        accessibilityRole="radio"
        accessibilityState={{ checked: on, disabled: isLifetime && owned }}
        onPress={() => choose(p)}
        style={{ borderWidth: on ? 2 : 1, borderColor: on ? colors.gold : colors.line, borderRadius: 14, padding: space.md, backgroundColor: colors.surface, opacity: isLifetime && owned ? 0.7 : 1 }}
      >
        <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }} gap={space.xs}>
          <T variant="small" color={colors.textMuted}>{name}</T>
          {p.period === 'year' && saving > 0 ? <Pill label={t('pro.yearly.tag', { pct: saving })} color={colors.gold} /> : null}
          {isLifetime && owned ? <Pill label={t('pro.lifetime.owned')} color={colors.success} icon="check" /> : isLifetime && founder ? <Pill label={t('pro.lifetime.badge')} color={colors.gold} /> : null}
        </Row>
        {/* The billed amount is the largest price on the card (App Store 3.1.2, Play). */}
        <T variant="heading" style={{ marginTop: space.xs }}>{price}</T>
        {p.period === 'year' ? <T variant="tiny" color={colors.textMuted}>{t('pro.yearly.perMonth', { price: money(p.pkg.product.price / 12, p.pkg.product.currencyCode) })}</T> : null}
        <T variant="small" style={{ marginTop: space.xs }}>{billing}</T>
        {isLifetime && founder && !owned ? <T variant="tiny" color={colors.gold} style={{ marginTop: space.xs }}>{t('pro.lifetime.founderNote')}</T> : null}
        {isLifetime && on && access?.storeSubscription && !owned ? (
          <View style={{ marginTop: space.sm }}>
            <Notice tone="info">{t('pro.lifetime.activeSubWarning')}</Notice>
          </View>
        ) : null}
      </Pressable>
    );
  };

  const cta = !plan ? '' : plan.period === 'lifetime' ? t('pro.cta.lifetime') : plan.trialDays ? t('pro.cta.trial', { trial: t('pro.trial.days', { n: plan.trialDays }) }) : t('pro.cta.continue');
  const legalUrl = (path: string) => `${API_URL}/${path}${getLocale() === 'pt' ? '?lang=pt' : ''}`;
  const choices = [yearly, monthly, lifetime].filter((p): p is Plan => !!p);

  return (
    <View>
      <T variant="tiny" color={colors.gold} style={{ letterSpacing: 1.5 }}>{t('pro.eyebrow')}</T>
      <T variant="title" style={{ marginTop: space.xs }}>{t('pro.headline')}</T>
      <T variant="small" color={colors.textMuted} style={{ marginTop: space.xs }}>{t('pro.sub')}</T>
      {status ? <View style={{ marginTop: space.sm, alignSelf: 'flex-start' }}><Pill label={status} color={colors.success} icon="check" /></View> : null}

      <View style={{ marginTop: space.md, gap: space.sm }}>
        {BENEFITS.map((b) => (
          <Row key={b.title} gap={space.sm} style={{ alignItems: 'flex-start' }}>
            <Icon name={b.icon} size={20} color={colors.gold} />
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong">{t(b.title)}</T>
              <T variant="small" color={colors.textMuted}>{t(b.body)}</T>
            </View>
          </Row>
        ))}
      </View>

      <View style={{ marginTop: space.lg, gap: space.sm }}>
        {!purchasesAvailable() ? (
          <Notice title={t('pro.unavailable.title')}>{t('pro.unavailable.body')}</Notice>
        ) : plans.isLoading ? (
          <Loading label={t('pro.loading')} />
        ) : choices.length === 0 ? (
          <Notice title={t('pro.unavailable.title')}>{t('pro.unavailable.body')}</Notice>
        ) : (
          <>
            {choices.map(card)}
            <Button label={cta} onPress={() => void purchase()} loading={busy} disabled={busy || !plan || (plan.period === 'lifetime' && owned)} style={{ marginTop: space.sm }} />
          </>
        )}
        {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      </View>

      <Row style={{ justifyContent: 'center', marginTop: space.md, flexWrap: 'wrap' }} gap={space.md}>
        {purchasesAvailable() ? <Button small variant="ghost" label={t('pro.restore')} disabled={busy} onPress={() => void restoreAll()} /> : null}
        {purchasesAvailable() && (access?.storeSubscription || (access?.source === 'store' && !access.lifetime)) ? <Button small variant="ghost" label={t('pro.manage')} onPress={() => void manageSubscriptions()} /> : null}
      </Row>
      <T variant="tiny" center color={colors.textMuted} style={{ marginTop: space.sm }}>{t('pro.legal.renewal')}</T>
      <Row style={{ justifyContent: 'center', marginTop: space.sm, flexWrap: 'wrap' }} gap={space.md}>
        <Button small variant="ghost" label={t('pro.legal.terms')} onPress={() => void Linking.openURL(legalUrl('terms'))} />
        <Button small variant="ghost" label={t('pro.legal.privacy')} onPress={() => void Linking.openURL(legalUrl('privacy'))} />
      </Row>
    </View>
  );
}

/** Pro on the Plans screen: status, or a button to the paywall. */
export function ProCard() {
  const { t } = useT();
  const access = useProAccess();
  const status = proStatusLabel(t, access);
  return (
    <Card accent={colors.gold} style={{ marginBottom: space.md }}>
      <Row gap={space.sm}>
        <Icon name="star" size={28} color={colors.gold} />
        <View style={{ flex: 1 }}>
          <T variant="heading">{t('pro.card.title')}</T>
          <T variant="tiny" color={colors.textMuted}>{t('pro.settings.detail')}</T>
        </View>
        {status ? <Pill label={status} color={colors.success} icon="check" /> : null}
      </Row>
      <Button label={status ? t('pro.card.title') : t('pro.card.get')} variant={status ? 'secondary' : 'primary'} icon="star" small onPress={() => router.push('/pro')} style={{ marginTop: space.md, alignSelf: 'flex-start' }} />
    </Card>
  );
}

/**
 * On history screens: says only the last 60 days show (free account, Pro on sale) and links to Pro.
 * Nothing is shown with Pro, while Pro isn't on sale, or on APIs without Pro.
 */
export function ProHistoryNotice() {
  const { t } = useT();
  const entitlements = useEntitlements();
  const days = entitlements.data?.freeLimits?.historyDays;
  if (!days || entitlements.data?.features.pro?.active !== false) return null;
  return (
    <Card style={{ marginBottom: space.md }}>
      <Row gap={space.sm} style={{ alignItems: 'center' }}>
        <Icon name="star" size={20} color={colors.gold} />
        <T variant="small" style={{ flex: 1 }}>{t('pro.history.notice', { n: days })}</T>
        <Button small variant="secondary" label={t('pro.history.cta')} onPress={() => router.push('/pro')} />
      </Row>
    </Card>
  );
}

/**
 * The oldest day (YYYY-MM-DD, UTC, as the API counts it) a free account sees, or null with Pro,
 * while Pro isn't on sale, or on APIs without Pro.
 */
export function useHistoryFloor(): string | null {
  const data = useEntitlements().data;
  const days = data?.freeLimits?.historyDays;
  if (!days || data?.features.pro?.active !== false) return null;
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - (days - 1));
  return d.toISOString().slice(0, 10);
}
