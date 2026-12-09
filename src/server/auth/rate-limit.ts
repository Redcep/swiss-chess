/**
 * In-memory failed-login limiter. This is a single-process local tool, so a
 * Map is sufficient; it resets on restart, which is an acceptable trade-off.
 */

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

interface Bucket {
  count: number;
  windowStart: number;
}

const failures = new Map<string, Bucket>();

export function isLoginBlocked(key: string, now: number = Date.now()): boolean {
  const bucket = failures.get(key);
  if (!bucket) return false;
  if (now - bucket.windowStart > WINDOW_MS) {
    failures.delete(key);
    return false;
  }
  return bucket.count >= MAX_FAILURES;
}

export function recordLoginFailure(key: string, now: number = Date.now()): void {
  const bucket = failures.get(key);
  if (!bucket || now - bucket.windowStart > WINDOW_MS) {
    failures.set(key, { count: 1, windowStart: now });
  } else {
    bucket.count += 1;
  }
}

export function clearLoginFailures(key: string): void {
  failures.delete(key);
}
