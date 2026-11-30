# Family Menu: feedback round 1 (design)

**Date:** 2026-11-30
**Status:** Approved by the owner, 2026-11-30
**Builds on:** [`2026-11-28-family-menu-design.md`](2026-11-28-family-menu-design.md) (all its hard rules still apply: French UI, kosher first, pure logic in `src/domain/`, never trust AI output)

---

## 1. Intent and the why

The family ran the first version and found it a good proof of concept. The owner sent eight pieces of feedback. Together they point at three gaps against the app's three objectives:

- **Mental load (objective 1):** the parents can't steer the generator ("there's chicken to use up", "Thursday is pizza night"), so they fix the menu by hand every week. Editing a meal works but the screen is ugly and awkward.
- **Ending the discussions (objective 2):** the parents don't hear about the kids' reactions, so they can't respond. The kids don't hear when the menu changes. Someone who has reacted to everything is still asked to react. Proposals created during voting are still shown after the week is locked.
- **Novelty (objective 3):** nobody understands how discoveries work: the ❤️/👍/👎 buttons and the "Ajouter à nos classiques" button are misleading.

**Delivery:** built in three internal steps (§6). The owner will only hand the new version to the family **once all three are done**, so there is no intermediate release to polish.

## 2. Goals, non-goals, anti-goals

**Goals**
1. Tapping a meal's photo or name opens its detail page.
2. Someone who has reacted to every meal is told "Tout est bon ✅" instead of being asked again.
3. Free-text **instructions** shape generation: notes for next week (anyone) and "redo the menu with an instruction" (parents).
4. Semi-permanent **habits** per weekday and meal, editable by the parents, applied every week.
5. Parents get a **summary** of each family member's activity (votes, comments, suggestions, absences), never one notification per action.
6. A parent can **search for and pick a different photo** for a dish.
7. Discoveries are **understandable**: the screen explains what a discovery is, what the opinion buttons do, and adding on the Discoveries tab adds discoveries.
8. Proposals left undecided **don't survive the lock**. Parents **edit the menu directly on "La semaine"** (mockup B), and the rest of the family gets a **summary of the changes**.

**Non-goals**
- Quantities and portions (so no "cook more for leftovers": "Restes" is just a dish).
- Structured, rule-based understanding of instructions. Free text is read by the AI only.
- Real-time (immediate) notifications.
- Multiple families, accounts, i18n (unchanged from the main design).

**Anti-goals**
- Nagging: a burst of activity must never produce a burst of notifications.
- An instruction overriding kosher or Shabbat rules. Kosher always wins.
- More work for the mother: habits are typed once; the instruction field is optional.
- The parents' editing screen looking worse than the rest of the app.

## 3. Constraints

- Everything from the main design §3 still applies (Vercel, Neon Postgres, swappable AI with rule-based fallback, French only).
- The scheduler: one idempotent `/api/cron/tick` runs every 15 minutes (cron-job.org + daily Vercel schedule as a safety net). Anything delayed rides on it, so a summary arrives 15–30 minutes after the activity ends.
- The rule-based fallback planner cannot read free text.
- Photos come from the Unsplash API (`UNSPLASH_ACCESS_KEY`); `src/services/photos.ts` currently fetches a single result.

## 4. Approaches

### 4.1 Activity summaries (goals 5 and 8)

| | Approach | Trade-off | Decision |
|---|---|---|---|
| **1** | **Activity journal:** every action writes a row; the tick groups each actor's rows once they've been quiet ~15 min and sends one summary to the right people | One new table; one mechanism serves both directions (kids → parents, parent → family) and absorbs new action kinds cheaply | **Chosen by the owner** |
| 2 | Recompute from existing `votes` / `comments` with a per-member "last summary at" | No new table, but dish changes by a parent and absences leave no usable trace; each needs a special case | Rejected |

### 4.2 Instructions and habits (goals 3 and 4)

What is decided: free text read by the AI, plus an optional pinned dish per habit.

| | Approach | Trade-off | Decision |
|---|---|---|---|
| **1** | **Two new tables:** `week_notes` (signed, consumed by a draft) and `habits` (weekday + slot + text + optional pinned dish) | Clean editing and history | **Chosen by the owner** |
| 2 | Store habits inside the `settings` JSON | Quicker, but awkward to edit and no history | Rejected |

### 4.3 Editing the menu (goal 8)

Three mockups were shown (`.superpowers/brainstorm/…/modifier-menu.html`): **A** list with photos + bottom sheet on the Chef page, **B** a "✏️ Changer" button on each photo of "La semaine" opening the same sheet, **C** a strip of swipeable replacements under each meal. **The owner chose B.** One page of the week for everyone; the parents correct it where they read it.

## 5. The design

### 5.1 Meal photo opens the meal page (goal 1)
On `/semaine`, the photo and the dish name of each card link to `/semaine/repas/[mealId]`, whether or not there are comments. The existing 💬 count stays. Interactive elements on the card (reaction bar, the parents' "✏️ Changer") keep their own action and don't navigate.

### 5.2 "Tout est bon" (goal 2)
A meal counts as handled for a member when they have voted on it **or** are absent for it. Meals without a dish don't count.
- `/semaine` banner while voting is open: all handled → green "Tout est bon ✅ · tu peux encore changer d'avis jusqu'à …"; otherwise the current terracotta banner, with "Encore N repas à voir".
- The home `VoteBar` uses the same rule (today it flips after a single vote): the pulsing dot and "Voter" only while something is left; then "Tout est bon ✅" / "Revoir".
- The deadline reminder (tick step 2) goes only to members with meals left (today: members with no vote at all).

### 5.3 Instructions: notes for next week (goal 3)

**Table `week_notes`:** `id`, `authorId → members`, `text` (≤ 300 chars), `createdAt`, `weekId → weeks` (null until consumed).

- **Writing:** a card "Une envie ou une consigne pour le prochain menu ?" at the bottom of `/semaine`, open to **everyone**, all the time. It lists the pending notes (author + text). Each author can delete their own note; a parent can delete any note.
- **Reading by the AI:** when a draft is generated (tick or button), every unconsumed note goes into the planning prompt, then gets that week's `weekId` (consumed). Next week starts empty. A redo uses the notes already attached to that week **plus** any pending ones (which it then consumes), so a note written after the draft is not lost.
- **Weight:** a parent's note is an **instruction** to follow; a child's note is a **wish** to honour when possible. The prompt says so explicitly and names the author.
- **Redo with an instruction:** "🔄 Refaire le menu" on the Chef page opens a sheet (replacing `window.confirm`): it shows the notes already attached to that week, a text field "Une consigne en plus ?" and the warning "Les avis déjà donnés seront effacés". Confirming saves the extra text as a parent note attached to the week, then regenerates with all of that week's notes. Redo is still allowed only before the lock (unchanged).

### 5.4 Habits (goal 4)

**Table `habits`:** `id`, `weekday` (mon…sun), `slot` (lunch/dinner), `text` (≤ 200 chars, may be empty if a dish is pinned), `pinnedDishId → dishes` (nullable, `on delete set null`), `createdBy`, `updatedAt`. At most one habit per weekday + slot.

- **Editing:** a "Nos habitudes" section in `/chef/reglages`, parents only. One row per planned weekday/slot (from the existing slot settings), each with a text field and an optional "plat imposé" picker. Examples: "Jeudi soir : soirée fun, pizza ou pâtes", "Dimanche soir" → pinned dish "Restes".
- **AI:** habits for the week's slots go into the planning prompt as standing instructions (parent weight), and into `suggestAlternative` for the slot concerned.
- **Pinned dish:** applied by the **domain planner** before scoring, and enforced again after the AI returns a plan (the pinned dish overwrites whatever the AI put there). So the pin holds with or without AI. A pinned dish still has to pass `mealCompatible` (kosher category vs slot kind). If it doesn't, the pin is ignored for that slot and the parents see a warning in "Nos habitudes". It skips the variety rule and the tag fit (a "Restes" dish isn't "festive").
- **"Restes":** a normal catalogue dish that the parents create (parve, ~5 min). No special code.
- **Kosher always wins:** every AI-chosen dish still goes through `src/domain/kosher.ts` and the existing validation. An instruction can't unlock a forbidden dish.

### 5.5 Photo search (goal 6)

- `photos.ts` gains `searchPhotos(query, count = 9)` returning `{ url, thumbUrl, author, authorUrl, downloadLocation }[]`. `findPhoto` reuses it.
- In the parents' dish editor (`BossDishTools`), a "🔎 Chercher une autre photo" button opens a sheet: a query field (prefilled, editable), a 3×3 grid of thumbnails with the photographer's name, and a "Plus de photos" button for the next page. Tapping a photo saves it on the dish immediately. The current "adresse d'une image" field stays as an escape hatch.
- On selection, the app calls Unsplash's `downloadLocation` (required by the Unsplash API guidelines).

### 5.6 Discoveries made clear (goal 7)

- **Add form:** on the Discoveries tab, the form adds **discoveries** for everyone, parents included ("Ajouter aux découvertes"). On the Classics tab, parents add classics ("Ajouter à nos classiques") and kids propose discoveries (unchanged).
- **Explanation:** a short card at the top of the Discoveries tab: "Les découvertes, ce sont des plats nouveaux. Le menu en glisse 1 ou 2 par semaine. Après l'avoir mangé, chacun dit s'il faut le garder, et les parents décident s'il devient un classique."
- **Opinion buttons:** labelled "Ton goût :" with a one-line hint under the tabs: "❤️ 👍 👎 : dis ce que tu aimes, le menu s'en sert pour choisir. Ce n'est pas un vote sur la semaine."
- Each discovery card shows its state: "Pas encore goûté" / "Goûté le …, X sur 4 veulent le garder".

### 5.7 Undecided proposals don't survive the lock (goal 8)

- **Locking by hand** with alternatives still pending: "Valider la semaine" opens a sheet: "Il reste N propositions en attente. On garde les plats prévus ?" → [Garder les plats prévus et valider] / [Voir les propositions].
- **When a week is locked** (by hand or auto-lock in tick step 1b), every pending alternative created before the lock is cleared (`alternativeDishId` / `alternativeReason` → null). The originals stay.
- **After the lock**, "À décider" only shows real adjustments created after the lock (e.g. "Personne n'est là : retirer ce repas ?"), as the main design intends.

### 5.8 Editing on "La semaine" (goal 8, mockup B)

- **Two weeks at once:** from the Friday draft until Sunday, `/semaine` shows the week being voted on, so today's locked week can't be reached, and the owner wants mid-week edits. When both exist, `/semaine` gets a two-tab switch at the top, "Cette semaine" / "Semaine prochaine", defaulting to the one being voted on (today's behaviour). Everyone sees the switch, not only the parents.
- **On `/semaine`, for parents only:** each card gets a "✏️ Changer" pill (top right of the photo), for preview, open and locked weeks.
- **The sheet** (bottom sheet, same visual language):
  - title "Mardi soir", subtitle "Remplacer « … » par…";
  - a search field over the catalogue;
  - filter chips: "Pour ce créneau" (default), "Rapide", "Léger", "Découvertes";
  - a 3-column grid of photos of the dishes that fit the slot (`fitsSlot`), excluding dishes already in the week;
  - a first tile "✨ Une idée de l'IA" (calls `suggestAlternative` with the slot's reasons and habit) that shows its pick before applying it;
  - "🚪 Pas de repas" and "Voir la fiche".
- **After a change:** the card updates, gets the "Modifié" badge, and a toast "Mardi → Shakshuka. La famille sera prévenue. **Annuler**" appears for ~6 seconds. Undo restores the previous dish and deletes the matching journal row if it hasn't been summarised yet.
- **The Chef page** loses the "Toute la semaine" list with drop-downs. It keeps: "Qui a réagi", "À décider", lock / send / redo, plus a link "Modifier le menu → La semaine" and a link to "Nos habitudes".
- Votes on a changed meal: the existing `changedSinceViewerVoted` badge stays. Voting rules don't change.

### 5.9 Activity summaries (goals 5 and 8)

**Table `activity_events`:** `id`, `actorId → members`, `kind` (`vote` | `comment` | `suggestion` | `absence` | `dish_changed` | `menu_redone`), `weekId` (nullable), `mealId` (nullable, `on delete set null`), `payload` jsonb (e.g. vote value, comment text, old/new dish names, date/slot), `createdAt`, `summarizedAt` (nullable).

- **Writing:** the services that record a vote, comment, suggestion or absence, change a dish (by hand, by accepting an alternative, or from the sheet), or redo a menu, insert a row in the same transaction. A vote changed several times keeps only its latest value in the summary.
- **Summarising (new tick step):** for each actor with unsummarised rows whose **latest** row is ≥ 15 min old: build one summary, send it, mark the rows summarised. The send uses the existing `notificationLog` claim so a double tick can't send twice.
- **Recipients:**
  - actions of a **child** (votes, comments, suggestions, absences) → both parents;
  - the same actions by a **parent** → the other parent;
  - `dish_changed` / `menu_redone` by a parent → every other member (kids and the other parent);
  - never the actor themself.
- **Content (French, short):**
  - "Emma a donné son avis : 8 👍, 2 👎, 3 commentaires" → `/chef`;
  - a single item spells it out: "Emma a commenté *Lasagnes* : « pas encore des pâtes 😩 »";
  - changes: "Menu modifié : mardi → Poulet rôti, jeudi → Pizza" → `/semaine`.
- **Preferences:** the existing `boss` category covers the summaries parents receive; a new `menuChanges` category (default on) covers change summaries. Both can be switched off in "Moi".
- The existing "everyone has reacted" / deadline notifications to parents stay.

## 6. Delivery steps (internal)

1. **Small fixes:** §5.1, §5.2, §5.5, §5.6, §5.7.
2. **Instructions and habits:** §5.3, §5.4.
3. **Summaries and editing on "La semaine":** §5.9, §5.8.

The family only gets the result after step 3.

## 7. Builder's calls made in this document (please check)

1. A child's note is a *wish* and a parent's note an *instruction* (owner agreed in conversation; restated here as the rule).
2. Notes are free text for the whole week; the AI works out "mardi soir" from the text. No per-day picker on notes.
3. A pinned habit dish skips variety and tag fit but not kosher/slot compatibility.
4. "Tout est bon" counts an absence as handled.
5. Undo window ~6 s; summary quiet time 15 min (so 15–30 min with the tick).
6. A parent's own votes/comments go to the other parent in a summary.
7. "Redo the menu" stays forbidden after the lock (unchanged); after the lock, parents edit meal by meal.
8. New notification category `menuChanges`; kids' activity rides on the existing `boss` category.
9. Photo search query prefilled with the dish name; the owner can type English keywords if results are poor.
10. "Cette semaine / Semaine prochaine" switch on `/semaine` when two weeks overlap, so the current week can be edited mid-week (§5.8).
11. A redo also picks up notes written after the draft (§5.3).

## 8. Left to the builder

- Exact prompt wording for instructions, wishes and habits, within §5.3–5.4.
- Bottom-sheet component (shared by the edit sheet, the photo picker, the redo sheet and the lock sheet).
- Summary wording beyond the examples, and how "À décider" / reactions highlight what's new since the last summary.
- Migration and index details for the three new tables.
