/**
 * Process-local sliding-window limiter for abuse-prone paths. Single-instance
 * preview uses this; a multi-instance deployment must move the counters to a
 * shared store.
 */
const buckets = new Map<string, number[]>();
const MAX_KEYS = 20_000;

export function allowWithin(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const hits = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    buckets.set(key, hits);
    return false;
  }
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > MAX_KEYS) {
    for (const [k, v] of buckets) {
      if (v.every((t) => now - t >= windowMs)) buckets.delete(k);
    }
  }
  return true;
}
