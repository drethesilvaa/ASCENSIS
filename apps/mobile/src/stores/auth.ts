import { create } from 'zustand';
import { cancelCycleReminders } from '@/services/cycleReminders';
import { cachedSession, stopOfflineCache } from '@/services/offlineCache';
import { api, ApiError, clearTokens, currentRefreshToken, loadTokens, refreshTokens, saveTokens, setSessionLostHandler } from '@/api/client';
import type { AuthResult, SessionUser } from '@/api/types';
import { queryClient } from '@/api/query';
import { clearPendingJoin } from '@/lib/pendingJoin';
import { identify, track } from '@/services/monitoring';
import { unregisterPush } from '@/services/push';

type Status = 'loading' | 'signedOut' | 'signedIn' | 'offline';

interface AuthState {
  status: Status;
  user: SessionUser | null;
  bootstrap: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  register: (input: { email: string; password: string; displayName: string; referralCode?: string; joinCreatorClub?: boolean }) => Promise<void>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const deviceTimezone = () => {
  const offset = -new Date().getTimezoneOffset();
  let timezone = 'UTC';
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';
  } catch {
    // Intl may be unavailable; the offset is what progression actually uses.
  }
  return { utcOffsetMinutes: offset, timezone };
};

export const useAuth = create<AuthState>((set, get) => ({
  status: 'loading',
  user: null,

  /** Restore the session from the keychain on launch. */
  async bootstrap() {
    setSessionLostHandler(() => {
      void cancelCycleReminders();
      queryClient.clear();
      void stopOfflineCache();
      set({ status: 'signedOut', user: null });
    });
    // An unreadable keychain (e.g. after a device restore) means signing in again, never a frozen splash screen.
    if (!(await loadTokens().catch(() => false))) {
      set({ status: 'signedOut', user: null });
      return;
    }
    try {
      const user = await api<SessionUser>('/auth/session');
      identify(user.id);
      set({ status: 'signedIn', user });
    } catch (error) {
      // Offline at launch: keep the tokens. Open on the cached copy of this account if there is one (A13),
      // else show a retry screen instead of signing out.
      if (error instanceof ApiError && error.isNetwork) {
        const cached = await cachedSession<SessionUser>();
        set(cached ? { status: 'signedIn', user: cached } : { status: 'offline' });
      }
      else set({ status: 'signedOut', user: null });
    }
  },

  async signIn(email, password) {
    const result = await api<AuthResult>('/auth/login', { method: 'POST', body: { email, password }, anonymous: true });
    await saveTokens(result);
    queryClient.clear();
    identify(result.user.id);
    track('signed_in');
    set({ status: 'signedIn', user: result.user });
  },

  async register(input) {
    // If the verification email could not be sent, the profile shows a notice with a resend button.
    const result = await api<AuthResult>('/auth/register', { method: 'POST', body: { ...input, ...deviceTimezone() }, anonymous: true });
    await saveTokens(result);
    // The sign-up form asked about the club already.
    if (input.referralCode) await clearPendingJoin();
    queryClient.clear();
    identify(result.user.id);
    track('signed_up');
    set({ status: 'signedIn', user: result.user });
  },

  async signOut() {
    // First, while still signed in: this device stops receiving the account's pushes.
    await unregisterPush();
    const token = currentRefreshToken();
    if (token) {
      // Best effort: the local session ends even if the server cannot be reached.
      await api('/auth/logout', { method: 'POST', body: { refreshToken: token }, anonymous: true }).catch(() => undefined);
    }
    await clearTokens();
    // Cycle reminders belong to this account: none may fire after it signs out.
    await cancelCycleReminders();
    queryClient.clear();
    await stopOfflineCache();
    track('signed_out');
    identify(null);
    set({ status: 'signedOut', user: null });
  },

  async refreshSession() {
    if (get().status !== 'signedIn') return;
    // A new token first: verifying the email only takes effect in tokens issued afterwards.
    await refreshTokens().catch(() => false);
    const user = await api<SessionUser>('/auth/session');
    set({ user });
  },
}));
