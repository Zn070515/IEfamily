export type Page = { limit: number; offset: number };

/** Query-string pagination with a bounded page size. */
export function pageFrom(
  query: Record<string, unknown> | undefined,
  defaultLimit = 50,
  maxLimit = 100,
): Page {
  const rawLimit = Number(query?.limit);
  const rawOffset = Number(query?.offset);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0
    ? Math.min(maxLimit, Math.floor(rawLimit))
    : defaultLimit;
  const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? Math.floor(rawOffset) : 0;
  return { limit, offset };
}
