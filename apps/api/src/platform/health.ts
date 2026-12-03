import { pool } from './db';

let cachedAt = 0;
let cachedOk = false;
const CACHE_MS = 5000;

/** Cached so an unauthenticated health endpoint cannot amplify DB load. */
export async function databaseReady(): Promise<boolean> {
  const now = Date.now();
  if (now - cachedAt < CACHE_MS) return cachedOk;
  try {
    await pool.query('SELECT 1');
    cachedOk = true;
  } catch {
    cachedOk = false;
  }
  cachedAt = now;
  return cachedOk;
}
