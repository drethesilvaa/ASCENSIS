import * as Application from 'expo-application';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { API_URL } from '@/api/client';
import { getSecret, setSecret } from '@/api/storage';
import { type AppVersionInfo, type UpdateState, dismissKey, updateState } from '@/lib/appUpdate';

const DISMISSED_KEY = 'ascensis.update.dismissed.v1';
/** Checked on launch and again when the app comes back, at most this often. */
const RECHECK_MS = 6 * 60 * 60 * 1000;

async function fetchInfo(): Promise<AppVersionInfo | null> {
  try {
    // Plain fetch, not the API client: this works signed out and never touches the session.
    const res = await fetch(`${API_URL}/app/version?platform=${Platform.OS}`);
    if (!res.ok) return null;
    return (await res.json()) as AppVersionInfo;
  } catch {
    return null;
  }
}

/**
 * Whether a newer store build exists. Only native changes need one; JavaScript changes arrive
 * over the air. Offline or on any error, nothing is shown, so a failed check never blocks anyone.
 */
export function useAppUpdate(): { state: UpdateState; dismiss: () => void } {
  const [state, setState] = useState<UpdateState>({ kind: 'none' });
  const lastCheck = useRef(0);

  useEffect(() => {
    let alive = true;
    const check = () => {
      if (Platform.OS === 'web' || Date.now() - lastCheck.current < RECHECK_MS) return;
      lastCheck.current = Date.now();
      void Promise.all([fetchInfo(), getSecret(DISMISSED_KEY).catch(() => null)]).then(([info, dismissed]) => {
        if (alive && info) setState(updateState({ version: Application.nativeApplicationVersion, build: Application.nativeBuildVersion }, info, dismissed));
      });
    };
    check();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') check(); });
    return () => { alive = false; sub.remove(); };
  }, []);

  const dismiss = useCallback(() => {
    setState((current) => {
      const key = dismissKey(current);
      if (key) void setSecret(DISMISSED_KEY, key).catch(() => undefined);
      return current.kind === 'required' ? current : { kind: 'none' };
    });
  }, []);

  return { state, dismiss };
}
