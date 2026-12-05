/**
 * Timestamps, in one shape.
 *
 * Postgres drivers do not agree on what a `timestamptz` is. The Postgres
 * client hands back a `Date`; the HTTP one hands back a string. Mono's domain
 * types say a timestamp is a string — it is what the file store writes, what
 * the shipped research contains, and what every comparison and sort above the
 * store expects — so a row is normalised here, once, instead of at every place
 * a timestamp is read.
 *
 * A `Date` that reaches a string method is a crash: `date.localeCompare` is
 * not a function, and the sort that asks for it takes the whole page down.
 */

/** A timestamp as an ISO string, whatever the driver handed back. */
export function asTimestamp(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value).toISOString();
  }
  return "";
}

/**
 * Two timestamps, newest first.
 *
 * The comparison is on text, so it only ever answers with a number — a `Date`
 * on either side is normalised first rather than throwing.
 */
export function byNewest(left: unknown, right: unknown): number {
  return asTimestamp(right).localeCompare(asTimestamp(left));
}
