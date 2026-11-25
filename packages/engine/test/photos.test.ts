import { describe, expect, it } from 'vitest';
import { canHavePhoto } from '../src/index.js';

describe('canHavePhoto', () => {
  it('allows training, sport, meals and recovery', () => {
    for (const key of ['running', 'strength_training', 'nutrition', 'recovery']) expect(canHavePhoto(key), key).toBe(true);
  });
  it('keeps sleep, water and habits without photos', () => {
    for (const key of ['sleep', 'hydration', 'habit', 'not-a-type']) expect(canHavePhoto(key), key).toBe(false);
  });
});
