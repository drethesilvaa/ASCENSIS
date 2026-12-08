import { HttpException, HttpStatus } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';

// OWASP-recommended Argon2id parameters (m = 19 MiB, t = 2, p = 1).
// `algorithm: 2` is Argon2id (the enum is a const enum, unusable under isolatedModules).
export const ARGON2 = { algorithm: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

/**
 * Each hash holds 19 MiB while it runs. Without a cap, a burst of sign-ins could
 * use gigabytes and get the container killed. At most MAX_ACTIVE run at once
 * (production has 2 vCPUs, so more would not finish sooner); up to MAX_QUEUED
 * wait their turn, and past that the request is turned away with 503.
 */
const MAX_ACTIVE = 4;
const MAX_QUEUED = 64;

let active = 0;
const waiting: Array<() => void> = [];

export const ARGON_BUSY = 'AUTH_BUSY';

async function withSlot<T>(work: () => Promise<T>): Promise<T> {
  if (active < MAX_ACTIVE) {
    active++;
  } else {
    if (waiting.length >= MAX_QUEUED) {
      throw new HttpException({ message: 'We are busy right now. Try again in a moment.', code: ARGON_BUSY, retryAfter: 5 }, HttpStatus.SERVICE_UNAVAILABLE);
    }
    // The slot is handed over directly by the finishing hash, so `active` does not change.
    await new Promise<void>((resolve) => waiting.push(resolve));
  }
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}

/** Argon2id hash of a password, within the concurrency cap. */
export const hashPassword = (password: string): Promise<string> => withSlot(() => hash(password, ARGON2));

/** True when the password matches. A malformed hash counts as no match. */
export const verifyPassword = (passwordHash: string, password: string): Promise<boolean> =>
  withSlot(() => verify(passwordHash, password).catch(() => false));

/** Checked when an email is unknown, so a wrong email takes as long as a wrong password. */
export const DUMMY_HASH = await hash('ascensis-timing-equaliser', ARGON2);
