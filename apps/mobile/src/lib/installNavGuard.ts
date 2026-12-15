import { router } from 'expo-router';
import { createNavGuard, navKey } from './navGuard';

const METHODS = ['push', 'navigate', 'replace', 'back', 'dismiss', 'dismissAll', 'dismissTo'] as const;

let installed = false;

/**
 * Guards the global router against double taps, once, for every existing `router.push(...)` call.
 * expo-router overwrites the methods on this object when the root layout first renders, so each one
 * is an accessor: whatever gets assigned is kept as the real method and always called through the guard.
 */
export function installNavGuard() {
  if (installed) return;
  installed = true;
  const guard = createNavGuard();
  const target = router as unknown as Record<string, unknown>;
  for (const method of METHODS) {
    let real = target[method];
    const guarded = (...args: unknown[]) => {
      if (typeof real !== 'function') return undefined;
      if (!guard(navKey(method, args), Date.now())) return undefined;
      return (real as (...a: unknown[]) => unknown).apply(router, args);
    };
    Object.defineProperty(target, method, {
      configurable: true,
      enumerable: true,
      get: () => guarded,
      set: (next: unknown) => {
        real = next;
      },
    });
  }
}
