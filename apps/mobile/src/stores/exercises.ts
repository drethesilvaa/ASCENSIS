import { File, Paths } from 'expo-file-system';
import type { ExerciseDef, ExerciseMode } from '@ascensis/engine';
import { create } from 'zustand';

export type CustomExercise = ExerciseDef & { createdAt: string };

const file = () => new File(Paths.document, 'ascensis-custom-exercises.json');

async function read(): Promise<CustomExercise[]> {
  try {
    const f = file();
    return f.exists ? (JSON.parse(await f.text()) as CustomExercise[]) : [];
  } catch {
    return [];
  }
}

async function write(items: CustomExercise[]) {
  const f = file();
  if (!f.exists) f.create();
  await f.write(JSON.stringify(items));
}

interface ExerciseState {
  items: CustomExercise[];
  load: () => Promise<void>;
  add: (input: { name: string; group: ExerciseDef['group']; mode: ExerciseMode }) => Promise<CustomExercise>;
}

export const useCustomExercises = create<ExerciseState>((set, get) => ({
  items: [],
  async load() {
    set({ items: await read() });
  },
  async add(input) {
    const key = `custom_${Date.now()}_${input.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;
    const item: CustomExercise = { ...input, key, createdAt: new Date().toISOString() };
    const items = [...get().items, item];
    set({ items });
    await write(items);
    return item;
  },
}));
