/** "2026-12-21" → "Mon, 21 Dec" (dates are calendar dates, so format in UTC). */
export function formatDeliveryDate(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** "Thu, 20 Dec – Sat, 22 Dec", or a single date when both ends match. */
export function formatDeliveryWindow(earliest: string, latest: string): string {
  return earliest === latest
    ? formatDeliveryDate(latest)
    : `${formatDeliveryDate(earliest)} – ${formatDeliveryDate(latest)}`;
}
