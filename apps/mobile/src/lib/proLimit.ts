import { router } from 'expo-router';
import { Platform } from 'react-native';
import { ApiError } from '@/api/client';
import type { TranslationKey } from '@/locales';
import { dialog } from '@/lib/dialog';
import { t } from '@/lib/i18n';

/**
 * The API refuses with 409 `{ code: 'pro_limit', limit, max }` when a free account reaches a limit
 * Ascensis Pro removes. Called for every failed query and mutation: offers Pro once, in the app's
 * language. Screens keep showing their own error text as before.
 */
let open = false;
export function offerProOnLimit(error: unknown): void {
  if (!(error instanceof ApiError) || error.code !== 'pro_limit' || open) return;
  showProLimit(String(error.body?.limit ?? ''), Number(error.body?.max ?? 0), error.message);
}

/** The "Free limit reached" dialog with "Get Pro", for a limit key from the API. */
export function showProLimit(limit: string, max: number, fallback = ''): void {
  if (open) return;
  const message = limit ? t(`pro.limit.${limit}` as TranslationKey, { n: max }) : fallback;
  // A count limit says so; a Pro-only feature (max 0) says it's part of Pro.
  const title = max > 0 ? t('pro.limit.title') : t('pro.locked.title');
  const toPro = () => router.push('/pro');
  if (Platform.OS === 'web') {
    if (globalThis.confirm?.(`${title}\n\n${message}\n\n${t('pro.card.get')}?`)) toPro();
    return;
  }
  open = true;
  dialog.alert(title, message, [
    { text: t('pro.limit.notNow'), style: 'cancel', onPress: () => { open = false; } },
    { text: t('pro.card.get'), onPress: () => { open = false; toPro(); } },
  ]);
}
