/** A vote speaks about the dish that was on the meal when it was cast: one cast before the dish changed no longer counts. */
export function countsForDish(vote: { updatedAt: Date }, changedAt: Date | null): boolean {
  return !changedAt || vote.updatedAt > changedAt;
}

/** A meal a parent changed after the lock can still get 👍/👎, for information only (the dish stays). */
export function votableAfterLock(
  meal: { changedAt: Date | null },
  week: { status: string; lockedAt: Date | null },
): boolean {
  return week.status === 'locked' && !!week.lockedAt && !!meal.changedAt && meal.changedAt > week.lockedAt;
}
