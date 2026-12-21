export interface RateLimitResult {
  ok: boolean;
  retryAfterSec: number;
}

export function createRateLimiter(options: { windowMs: number; max: number }) {
  const hits = new Map<string, number[]>();

  return {
    check(key: string, now = Date.now()): RateLimitResult {
      const recent = (hits.get(key) ?? []).filter((stamp) => now - stamp < options.windowMs);
      if (recent.length >= options.max) {
        const retryAfterSec = Math.max(1, Math.ceil((recent[0]! + options.windowMs - now) / 1000));
        hits.set(key, recent);
        return { ok: false, retryAfterSec };
      }
      recent.push(now);
      hits.set(key, recent);
      return { ok: true, retryAfterSec: 0 };
    },
    reset() {
      hits.clear();
    },
  };
}

export function createSemaphore(max: number) {
  let active = 0;
  const waiting: Array<() => void> = [];

  return async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
    if (active >= max) {
      await new Promise<void>((resolve) => waiting.push(resolve));
    }
    active += 1;
    try {
      return await fn();
    } finally {
      active -= 1;
      const next = waiting.shift();
      if (next) next();
    }
  };
}
