/** How many planned meals (with a dish) a member has neither voted on nor said they'd miss. */
export function remainingToReview(
  meals: { hasDish: boolean; voterIds: string[]; absentIds: string[] }[],
  memberId: string,
): number {
  return meals.filter((m) => m.hasDish && !m.voterIds.includes(memberId) && !m.absentIds.includes(memberId)).length;
}
