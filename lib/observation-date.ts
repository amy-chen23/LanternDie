const observationDateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

export function formatObservationDate(value: string): string {
  // Observation dates are calendar dates, independent of the viewer's time zone.
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? value : observationDateFormat.format(date);
}
