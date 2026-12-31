// Railway journey dates use IST, independent of the device's local timezone.
export function indiaDate(offsetDays = 0, now = Date.now()): string {
  return new Date(now + 330 * 60_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

export function validJourneyDate(value: string, today = indiaDate()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < today) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
