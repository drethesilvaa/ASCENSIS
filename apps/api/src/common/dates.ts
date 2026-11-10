import { localDateFor } from '@ascensis/engine';

/** The athlete's current calendar day. */
export function todayFor(utcOffsetMinutes: number, now: Date = new Date()): string {
  return localDateFor(now, utcOffsetMinutes);
}

/** A clock that tests can replace to make calculations reproducible. */
export class Clock {
  now(): Date {
    return new Date();
  }
}

export const isUuid = (value: string): boolean => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
