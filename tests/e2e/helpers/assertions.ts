/**
 * ACP-specific test assertions and helpers for E2E tests.
 */

import { expect } from 'vitest';

/** Wait for a condition to be true, polling at intervals */
export function waitFor<T>(
  fn: () => T | undefined | null | false,
  opts: { timeout?: number; interval?: number } = {},
): Promise<T> {
  const { timeout = 10000, interval = 100 } = opts;
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeout;
    const check = () => {
      const result = fn();
      if (result) return resolve(result);
      if (Date.now() > deadline) return reject(new Error('waitFor timeout'));
      setTimeout(check, interval);
    };
    check();
  });
}

/** Assert that an ACP session went through the expected lifecycle */
export function assertSessionLifecycle(
  states: string[],
  expected: string[],
): void {
  expect(states).toEqual(expect.arrayContaining(expected));
}
