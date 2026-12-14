import { deleteSecret, getSecret, setSecret } from '@/api/storage';

/**
 * A creator club link opened before the account could use it (signed out, email
 * not verified, or setup unfinished). Kept so the club is offered once it can.
 */
const KEY = 'ascensis.pendingJoin';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export const savePendingJoin = (code: string): Promise<void> => setSecret(KEY, JSON.stringify({ code, at: Date.now() })).catch(() => undefined);

export const clearPendingJoin = (): Promise<void> => deleteSecret(KEY).catch(() => undefined);

/** The waiting code, once: reading it forgets it. */
export async function takePendingJoin(): Promise<string | null> {
  const raw = await getSecret(KEY).catch(() => null);
  if (!raw) return null;
  await clearPendingJoin();
  try {
    const { code, at } = JSON.parse(raw) as { code?: unknown; at?: unknown };
    return typeof code === 'string' && typeof at === 'number' && Date.now() - at < MAX_AGE_MS ? code : null;
  } catch {
    return null;
  }
}
