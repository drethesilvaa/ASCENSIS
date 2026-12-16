import { NativeModules, Platform } from 'react-native';
import type { PurchasesPackage } from 'react-native-purchases';
import { api } from '@/api/client';
import { queryClient } from '@/api/query';
import type { Entitlements, PaidFeature } from '@/api/types';

/**
 * In-app subscriptions (Coach, Organisations) through RevenueCat.
 *
 * - The RevenueCat App User ID is the API user id, so its webhooks map straight to our accounts.
 * - Each feature has its own RevenueCat offering, named like the feature (`coach`, `organisations`),
 *   holding a monthly and a yearly package.
 * - The API decides access. After a purchase or restore the app asks the API to re-read RevenueCat
 *   (POST /me/entitlements/refresh) so access starts at once instead of when the webhook lands.
 * - Builds without the native module (older binaries reached by an over-the-air update) simply
 *   report that purchases are unavailable instead of crashing.
 */

const API_KEY = Platform.select({ ios: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY, android: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY });

type PurchasesModule = typeof import('react-native-purchases').default;
let module: PurchasesModule | null | undefined;
let configured = false;

function sdk(): PurchasesModule | null {
  if (module !== undefined) return module;
  module = null;
  if (Platform.OS === 'web' || !API_KEY || !NativeModules.RNPurchases) return module;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    module = (require('react-native-purchases') as typeof import('react-native-purchases')).default;
  } catch {
    module = null;
  }
  return module;
}

export function purchasesAvailable(): boolean {
  return !!sdk();
}

/** Call when someone signs in (or a stored session is restored); null when they sign out. */
export async function setPurchasesUser(userId: string | null): Promise<void> {
  const Purchases = sdk();
  if (!Purchases) return;
  try {
    if (!configured) {
      if (!userId) return;
      Purchases.configure({ apiKey: API_KEY!, appUserID: userId });
      configured = true;
      return;
    }
    if (userId) await Purchases.logIn(userId);
    else if (!(await Purchases.isAnonymous())) await Purchases.logOut();
  } catch {
    // Never block signing in or out on the store.
  }
}

export interface Plan {
  pkg: PurchasesPackage;
  period: 'month' | 'year' | 'lifetime';
  price: string;
  /** e.g. "7-day free trial", when the store offers one to this person. */
  trial: string | null;
  /** Free-trial length in days, when this person can get one. */
  trialDays: number | null;
}

/** The monthly and yearly plans for a feature, in the store's local currency. Empty when unavailable. */
export async function plansFor(feature: PaidFeature): Promise<Plan[]> {
  const Purchases = sdk();
  if (!Purchases || !configured) return [];
  const offerings = await Purchases.getOfferings();
  const offering = offerings.all[feature];
  if (!offering) return [];
  const eligible = await trialEligibility(Purchases, [offering.monthly, offering.annual]);
  const plans: Plan[] = [];
  for (const pkg of [offering.monthly, offering.annual]) {
    if (!pkg) continue;
    const days = eligible(pkg) ? trialDays(pkg) : null;
    plans.push({ pkg, period: pkg === offering.annual ? 'year' : 'month', price: pkg.product.priceString, trial: trialLabel(pkg, days), trialDays: days });
  }
  // Pro's offering also holds Lifetime (a one-time purchase).
  if (offering.lifetime) plans.push({ pkg: offering.lifetime, period: 'lifetime', price: offering.lifetime.product.priceString, trial: null, trialDays: null });
  return plans;
}

/**
 * Whether this person can still get a package's free trial. Apple tells us (returning
 * subscribers can't); Google only lists the free phase to people who can use it.
 * Unknown counts as eligible only on Android, so iOS never promises a trial it won't give.
 */
async function trialEligibility(Purchases: PurchasesModule, pkgs: (PurchasesPackage | null)[]): Promise<(pkg: PurchasesPackage) => boolean> {
  if (Platform.OS !== 'ios') return () => true;
  try {
    const ids = pkgs.filter((p): p is PurchasesPackage => !!p).map((p) => p.product.identifier);
    const result = await Purchases.checkTrialOrIntroductoryPriceEligibility(ids);
    // INTRO_ELIGIBILITY_STATUS_ELIGIBLE = 2
    return (pkg) => result[pkg.product.identifier]?.status === 2;
  } catch {
    return () => false;
  }
}

function trialDays(pkg: PurchasesPackage): number | null {
  const intro = pkg.product.introPrice;
  if (intro && intro.price === 0) return toDays(intro.periodNumberOfUnits, intro.periodUnit);
  const free = pkg.product.defaultOption?.freePhase?.billingPeriod;
  if (free) return toDays(free.value, free.unit);
  return null;
}

function toDays(count: number, unit: string): number | null {
  const u = unit.toLowerCase();
  return u === 'day' ? count : u === 'week' ? count * 7 : u === 'month' ? count * 30 : null;
}

function trialLabel(pkg: PurchasesPackage, days: number | null): string | null {
  if (days === null) return null;
  const intro = pkg.product.introPrice;
  if (intro && intro.price === 0) return periodLabel(intro.periodNumberOfUnits, intro.periodUnit);
  const free = pkg.product.defaultOption?.freePhase?.billingPeriod;
  if (free) return periodLabel(free.value, free.unit);
  return null;
}

function periodLabel(count: number, unit: string): string {
  const u = unit.toLowerCase();
  const days = u === 'day' ? count : u === 'week' ? count * 7 : null;
  if (days) return `${days}-day free trial`;
  return `${count}-${u} free trial`;
}

export type PurchaseOutcome = 'purchased' | 'cancelled';

/** Buys a plan and refreshes access. Throws on a real error (shown to the user). */
export async function buy(plan: Plan): Promise<PurchaseOutcome> {
  const Purchases = sdk();
  if (!Purchases) throw new Error('Purchases are not available on this device.');
  try {
    await Purchases.purchasePackage(plan.pkg);
  } catch (error) {
    if ((error as { userCancelled?: boolean | null }).userCancelled) return 'cancelled';
    throw error;
  }
  await refreshAccess();
  return 'purchased';
}

/** "Restore purchases" (required by Apple): re-links store purchases to this account. */
export async function restore(): Promise<Entitlements> {
  const Purchases = sdk();
  if (!Purchases) throw new Error('Purchases are not available on this device.');
  await Purchases.restorePurchases();
  return refreshAccess();
}

/** Opens the store's own screen to change or cancel a subscription. */
export async function manageSubscriptions(): Promise<void> {
  const Purchases = sdk();
  if (!Purchases) return;
  if (Platform.OS === 'ios') return Purchases.showManageSubscriptions();
  const info = await Purchases.getCustomerInfo();
  const { Linking } = await import('react-native');
  await Linking.openURL(info.managementURL ?? 'https://play.google.com/store/account/subscriptions');
}

async function refreshAccess(): Promise<Entitlements> {
  const summary = await api<Entitlements>('/me/entitlements/refresh', { method: 'POST' });
  queryClient.setQueryData(['entitlements'], summary);
  return summary;
}
