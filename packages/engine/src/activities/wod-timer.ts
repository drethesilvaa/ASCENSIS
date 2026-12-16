/** The WOD clock, as a pure function of the seconds since it started. */
export type WodTimerMode = 'stopwatch' | 'countdown' | 'emom' | 'tabata';

export interface WodTimerConfig {
  mode: WodTimerMode;
  /** Countdown and EMOM length; stopwatch cap. */
  totalSec?: number;
  /** EMOM interval (60 = every minute, 120 = E2MOM). */
  intervalSec?: number;
}

export interface WodTimerState {
  /** What the clock shows. */
  displaySec: number;
  phase: 'work' | 'rest';
  /** 1-based interval, 0 when the mode has none. */
  round: number;
  rounds: number;
  done: boolean;
}

export const TABATA = { workSec: 20, restSec: 10, rounds: 8 } as const;

export function wodTimer(config: WodTimerConfig, elapsedSec: number): WodTimerState {
  const t = Math.max(0, Math.floor(elapsedSec));
  const total = config.mode === 'tabata' ? (TABATA.workSec + TABATA.restSec) * TABATA.rounds : config.totalSec ?? 0;
  const done = total > 0 && t >= total;
  const at = done ? total : t;
  if (config.mode === 'stopwatch') return { displaySec: at, phase: 'work', round: 0, rounds: 0, done };
  if (config.mode === 'countdown') return { displaySec: total - at, phase: 'work', round: 0, rounds: 0, done };
  const interval = config.mode === 'tabata' ? TABATA.workSec + TABATA.restSec : config.intervalSec || 60;
  const rounds = Math.ceil(total / interval);
  const round = Math.min(rounds, Math.floor(at / interval) + 1);
  const into = done ? interval : at % interval;
  if (config.mode === 'emom') return { displaySec: done ? 0 : interval - into, phase: 'work', round, rounds, done };
  const work = into < TABATA.workSec;
  return { displaySec: done ? 0 : work ? TABATA.workSec - into : interval - into, phase: work ? 'work' : 'rest', round, rounds, done };
}
