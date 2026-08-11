function daysUntil(dateStr: string): number {
  const target = new Date(`${dateStr}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

/** True if an air date is missing or still in the future. */
export function isUnaired(airDate: string | null | undefined): boolean {
  if (!airDate) return true;
  return daysUntil(airDate) > 0;
}

/**
 * A show's airing span: "2018–2026" for one that has ended, "2020–Present" while it's still
 * running, or a bare "2019" when it started and finished in the same year. Null without a start.
 */
export function formatYearRange(
  firstAirDate: string | null | undefined,
  lastAirDate: string | null | undefined,
  finished: boolean,
): string | null {
  const start = firstAirDate?.slice(0, 4);
  if (!start) return null;
  if (!finished) return `${start}–Present`;

  const end = lastAirDate?.slice(0, 4);
  return !end || end === start ? start : `${start}–${end}`;
}

/** "Tomorrow" / "In N days" for a future air date. Returns null for past/today dates. */
export function formatCountdown(airDate: string | null | undefined): string | null {
  if (!airDate) return null;
  const days = daysUntil(airDate);
  if (days <= 0) return null;
  if (days === 1) return 'Tomorrow';
  return `In ${days} days`;
}
