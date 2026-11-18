import { File, Paths } from 'expo-file-system';
import { trackWrite } from '@/services/monitoring';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { api, ApiError } from '@/api/client';
import { queryClient } from '@/api/query';

/**
 * Offline outbox: new activity logs and, since A13, edits, deletions and
 * quest claims.
 *
 * If a write cannot be sent because the device is offline, it is kept
 * here (on disk) and sent as soon as a connection is available. The server
 * is still the only authority: nothing is credited until it accepts the
 * entry, and its duplicate detection makes a retry after an uncertain
 * failure safe.
 */
import { failureOutcome, queueAfter, type OutboxKind } from './outbox-rules';

export type { OutboxKind };

export interface PendingActivity {
  localId: string;
  queuedAt: string;
  /** Absent on entries queued before A13: a new activity log. */
  kind?: OutboxKind;
  method?: 'POST' | 'PATCH' | 'DELETE';
  path?: string;
  /** What the athlete sees in the queue, e.g. "Delete Running (12 Nov)". */
  label?: string;
  body?: Record<string, unknown>;
  /** Set when the server refused the entry for good; kept so the athlete can see why. */
  rejection?: string;
}

const KEY = 'ascensis.outbox';
const file = () => new File(Paths.document, 'ascensis-outbox.json');

async function read(): Promise<PendingActivity[]> {
  try {
    if (Platform.OS === 'web') return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '[]') as PendingActivity[];
    const f = file();
    return f.exists ? (JSON.parse(await f.text()) as PendingActivity[]) : [];
  } catch {
    return [];
  }
}

async function write(items: PendingActivity[]): Promise<void> {
  const json = JSON.stringify(items);
  if (Platform.OS === 'web') {
    globalThis.localStorage?.setItem(KEY, json);
    return;
  }
  const f = file();
  if (!f.exists) f.create();
  await f.write(json);
}

interface OutboxState {
  items: PendingActivity[];
  flushing: boolean;
  load: () => Promise<void>;
  add: (body: Record<string, unknown>) => Promise<void>;
  /** Queue any supported write (A13). An edit replaces an earlier queued edit of the same record. */
  enqueue: (op: { kind: OutboxKind; method: 'POST' | 'PATCH' | 'DELETE'; path: string; label: string; body?: Record<string, unknown> }) => Promise<void>;
  remove: (localId: string) => Promise<void>;
  flush: () => Promise<{ sent: number; rejected: number }>;
}

export const useOutbox = create<OutboxState>((set, get) => ({
  items: [],
  flushing: false,

  async load() {
    set({ items: await read() });
  },

  async add(body) {
    const item: PendingActivity = { localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, queuedAt: new Date().toISOString(), body };
    const items = [...get().items, item];
    set({ items });
    await write(items);
  },

  async enqueue(op) {
    const item: PendingActivity = { localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, queuedAt: new Date().toISOString(), ...op };
    const items = [...queueAfter(get().items, op), item];
    set({ items });
    await write(items);
  },

  async remove(localId) {
    const items = get().items.filter((i) => i.localId !== localId);
    set({ items });
    await write(items);
  },

  /** Try to send everything that is waiting. Stops at the first network failure. */
  async flush() {
    if (get().flushing) return { sent: 0, rejected: 0 };
    set({ flushing: true });
    let sent = 0;
    let rejected = 0;
    try {
      for (const item of get().items.filter((i) => !i.rejection)) {
        const method = item.method ?? 'POST';
        const path = item.path ?? '/activities';
        try {
          await api(path, { method, body: item.body });
          trackWrite(method, path, item.body);
          sent++;
          await get().remove(item.localId);
        } catch (error) {
          const outcome = error instanceof ApiError ? failureOutcome(item, error) : 'reject';
          if (outcome === 'keep') break; // still offline — keep everything
          if (outcome === 'done') {
            // It already happened (a retried log, or a record already deleted).
            await get().remove(item.localId);
            continue;
          }
          rejected++;
          const items = get().items.map((i) => (i.localId === item.localId ? { ...i, rejection: error instanceof Error ? error.message : 'The server refused this entry.' } : i));
          set({ items });
          await write(items);
        }
      }
    } finally {
      set({ flushing: false });
    }
    if (sent > 0) void queryClient.invalidateQueries();
    return { sent, rejected };
  },
}));
