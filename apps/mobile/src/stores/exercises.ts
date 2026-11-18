import { File, Paths } from 'expo-file-system';
import { customExerciseKey, type ExerciseDef, type ExerciseMode } from '@ascensis/engine';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { api } from '@/api/client';

/**
 * Custom exercises (A11, report F09). Kept on the server so they follow the
 * athlete across devices and validate when a session is logged, and cached on
 * disk so the picker works offline. The key (`custom:<group>:<mode>:<slug>`)
 * is computed the same way on both sides, so a set logged offline is valid
 * before the exercise itself has reached the server.
 */
export type CustomExercise = ExerciseDef & { id?: string; createdAt: string; pending?: boolean };

const KEY = 'ascensis.custom-exercises';
const file = () => new File(Paths.document, 'ascensis-custom-exercises.json');

async function read(): Promise<CustomExercise[]> {
  try {
    if (Platform.OS === 'web') return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '[]') as CustomExercise[];
    const f = file();
    return f.exists ? (JSON.parse(await f.text()) as CustomExercise[]) : [];
  } catch {
    return [];
  }
}

async function write(items: CustomExercise[]) {
  try {
    const json = JSON.stringify(items);
    if (Platform.OS === 'web') return void globalThis.localStorage?.setItem(KEY, json);
    const f = file();
    if (!f.exists) f.create();
    await f.write(json);
  } catch {
    // The server copy is the source of truth; the cache is a convenience.
  }
}

interface Remote {
  id: string;
  key: string;
  name: string;
  group: ExerciseDef['group'];
  mode: ExerciseMode;
  createdAt: string;
}
const fromRemote = (r: Remote): CustomExercise => ({ id: r.id, key: r.key, name: r.name, group: r.group, mode: r.mode, createdAt: r.createdAt });
const upload = (e: Pick<CustomExercise, 'name' | 'group' | 'mode'>) => api<Remote>('/catalog/exercises/custom', { method: 'POST', body: { name: e.name, group: e.group, mode: e.mode } });

interface ExerciseState {
  items: CustomExercise[];
  /** Read the cache, then sync with the server (uploading anything created offline or before A11). */
  load: () => Promise<void>;
  add: (input: { name: string; group: ExerciseDef['group']; mode: ExerciseMode }) => Promise<CustomExercise>;
}

export const useCustomExercises = create<ExerciseState>((set, get) => ({
  items: [],
  async load() {
    const cached = await read();
    set({ items: cached });
    try {
      // Local-only entries: offline creations, and pre-A11 "custom_…" keys the server never knew.
      for (const e of cached.filter((c) => c.pending || !c.key.startsWith('custom:'))) await upload(e);
      const { items } = await api<{ items: Remote[] }>('/catalog/exercises/custom');
      const next = items.map(fromRemote);
      set({ items: next });
      await write(next);
    } catch {
      // Offline or signed out: keep the cache.
    }
  },
  async add(input) {
    let item: CustomExercise;
    try {
      item = fromRemote(await upload(input));
    } catch {
      item = { ...input, key: customExerciseKey(input.group, input.mode, input.name), createdAt: new Date().toISOString(), pending: true };
    }
    const items = [...get().items.filter((e) => e.key !== item.key), item];
    set({ items });
    await write(items);
    return item;
  },
}));
