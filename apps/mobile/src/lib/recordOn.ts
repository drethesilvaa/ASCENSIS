import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** Where each sport was last recorded (watch or phone), so the start screen opens on the same choice. */
export type RecordOn = 'phone' | 'watch';
const KEY = 'ascensis.record-on';
const web = Platform.OS === 'web';

export function loadRecordOn(): Record<string, RecordOn> {
  try {
    const raw = web ? globalThis.localStorage?.getItem(KEY) : SecureStore.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== 'object') return {};
    return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, RecordOn] => entry[1] === 'phone' || entry[1] === 'watch'));
  } catch {
    return {};
  }
}

export function saveRecordOn(choices: Record<string, RecordOn>): void {
  const json = JSON.stringify(choices);
  try {
    if (web) globalThis.localStorage?.setItem(KEY, json);
    else void SecureStore.setItemAsync(KEY, json).catch(() => undefined);
  } catch {
    // A lost preference only means the default (watch) next time.
  }
}
