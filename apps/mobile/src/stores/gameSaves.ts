import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { create } from 'zustand';
import type { SudokuState } from '@/lib/sudokuState';

/**
 * Games in progress, kept on disk so leaving the screen or closing the app
 * never loses a board. One save per slot: each free-play level, and each
 * day's daily puzzle.
 */
export interface SudokuSave {
  game: 'sudoku';
  level: string;
  seed: number;
  daily?: string;
  state: SudokuState;
  /** Active play time so far (paused time is not counted). */
  elapsedMs: number;
  savedAt: string;
}

export interface MathSave {
  game: 'math';
  level: string;
  seed: number;
  daily?: string;
  /** Wall-clock start: a sprint keeps running while the app is closed, so it cannot be paused to think. */
  startedAt: number;
  answers: [number, number][];
  savedAt: string;
}

export type GameSave = SudokuSave | MathSave;

export const saveSlot = (game: string, level: string, daily?: string) => (daily ? `${game}:daily:${daily}` : `${game}:${level}`);

const KEY = 'ascensis.game-saves';
const file = () => new File(Paths.document, 'ascensis-game-saves.json');

async function read(): Promise<Record<string, GameSave>> {
  try {
    if (Platform.OS === 'web') return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') as Record<string, GameSave>;
    const f = file();
    return f.exists ? (JSON.parse(await f.text()) as Record<string, GameSave>) : {};
  } catch {
    return {};
  }
}

async function write(saves: Record<string, GameSave>): Promise<void> {
  try {
    const json = JSON.stringify(saves);
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(KEY, json);
      return;
    }
    const f = file();
    if (!f.exists) f.create();
    await f.write(json);
  } catch {
    // A save that cannot be written only costs the game in progress.
  }
}

/** Saves older than this are dropped on load (a daily puzzle is only worth finishing on its day anyway). */
const KEEP_DAYS = 14;

interface GameSavesState {
  saves: Record<string, GameSave>;
  loaded: boolean;
  load: () => Promise<void>;
  put: (slot: string, save: GameSave) => void;
  remove: (slot: string) => void;
}

export const useGameSaves = create<GameSavesState>((set, get) => ({
  saves: {},
  loaded: false,

  async load() {
    if (get().loaded) return;
    const cutoff = Date.now() - KEEP_DAYS * 86_400_000;
    const saves = Object.fromEntries(Object.entries(await read()).filter(([, s]) => Date.parse(s.savedAt) >= cutoff));
    set({ saves, loaded: true });
  },

  put(slot, save) {
    const saves = { ...get().saves, [slot]: save };
    set({ saves });
    void write(saves);
  },

  remove(slot) {
    if (!(slot in get().saves)) return;
    const { [slot]: _, ...saves } = get().saves;
    set({ saves });
    void write(saves);
  },
}));
