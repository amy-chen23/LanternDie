type KillSubmission = { created_at: string; workflow_status: string; verified_kills: number };

// Calendar dates in the member's device timezone; UTC ordinals avoid DST-length
// days. Upload date defines the activity day, even if detection finishes later.
function localDay(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
}

export function currentKillStreak(reports: KillSubmission[], now = new Date()): number {
  const days = new Set<number>();
  for (const report of reports) {
    if (report.workflow_status !== 'published' || !Number.isSafeInteger(report.verified_kills) || report.verified_kills <= 0) continue;
    const created = new Date(report.created_at);
    if (!Number.isNaN(created.getTime())) days.add(localDay(created));
  }
  const today = localDay(now);
  // Yesterday's run remains current until the member has had all of today
  // to continue it. Multiple photos/boxes on one day count as one streak day.
  let day = days.has(today) ? today : today - 1;
  let streak = 0;
  while (days.has(day)) { streak++; day--; }
  return streak;
}
