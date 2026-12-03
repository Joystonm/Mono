const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parts(value: string | number | Date) {
  const date = value instanceof Date ? value : new Date(value);
  return {
    day: date.getUTCDate(),
    month: MONTHS[date.getUTCMonth()],
    year: date.getUTCFullYear(),
    hours: String(date.getUTCHours()).padStart(2, "0"),
    minutes: String(date.getUTCMinutes()).padStart(2, "0"),
  };
}

/**
 * Locale-independent date rendering.
 *
 * `toLocaleDateString()` differs between the Node server and the browser, which
 * breaks hydration for anything rendered on both. These helpers format in UTC
 * with a fixed layout so the markup is byte-identical on both sides.
 */
export function formatDate(value: string | number | Date): string {
  const { day, month, year } = parts(value);
  return `${day} ${month} ${year}`;
}

export function formatDateTime(value: string | number | Date): string {
  const { day, month, year, hours, minutes } = parts(value);
  return `${day} ${month} ${year}, ${hours}:${minutes} UTC`;
}

/** "9 min", "1h 12m" — the wall-clock time a run took. */
export function formatDuration(from: string, to: string): string {
  const ms = new Date(to).getTime() - new Date(from).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return "<1 min";
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
