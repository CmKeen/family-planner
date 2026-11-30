# Feedback round 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the owner's eight pieces of feedback: clearer week screens, instructions and habits that steer generation, grouped activity summaries, a photo picker, understandable discoveries, and menu editing directly on "La semaine".

**Architecture:** Pure rules go in `src/domain/` (progress count, plan guidance and pins, activity summaries), unit-tested. Three new tables (`week_notes`, `habits`, `activity_events`) are wrapped by services that take `db` first. The tick gains one step that sends summaries. UI changes reuse the existing visual language, plus one shared `BottomSheet`.

**Tech Stack:** Next.js 16.4 App Router (read `node_modules/next/dist/docs/` before touching routing or server actions), React 19.3, Drizzle + Postgres (PGlite in tests), Zod 4, Vitest + Testing Library, Tailwind.

**Spec:** `docs/superpowers/specs/2026-11-30-feedback-round-1-design.md` (read it with this plan; section numbers below, such as §5.3, refer to it).

## Global Constraints

- French-only UI, strings written inline, no i18n library. Copy given in the spec is used verbatim.
- Kosher always wins: every dish the AI or the planner chooses still passes `validatePlan` / `fitsSlot` / `mealCompatible`. No instruction or habit bypasses `src/domain/kosher.ts`.
- Never trust AI output: Zod-parse it, validate it, fall back to the rule-based planner.
- Pure logic lives in `src/domain/` (no I/O). Services take `db` first. No `console.log`: use `log` from `src/lib/log.ts`.
- Test first. Service tests use `createTestDb()` + `seedFamily` / `seedCatalog` (`src/services/fixtures.ts`).
- After a schema change: `npm run db:generate`, and commit the generated SQL in `drizzle/`.
- Limits: note text ≤ 300 chars, habit text ≤ 200 chars, summary quiet time 15 min, undo toast ~6 s, photo grid 9 per page.
- Each task ends with `npm test` and `npm run typecheck` green. UI tasks also need `npm run build` green.
- Commits end with the line `Claude-Session: https://claude.ai/code/session_01A6zsrA6Wb49ssdfCncbYJn`.

## Review Focus

1. **A change on a draft still in preview** must not notify the kids, who can't see the draft yet. Only the other parent gets it. Test: Task 12, `dish change on a preview week goes to the other boss only`.
2. **A pinned dish that is archived or needs review** is silently ignored: generation still fills the slot normally. A pinned dish is never placed on any other slot. Tests: Task 7, `pin to a dish missing from the catalogue is ignored` and `pinned dish is not used elsewhere`.
3. **Votes that flip within a session** (👍 → 👎 → removed) are summarised in their final state. A dish changed and then undone produces no change notification. Tests: Task 11, `vote flips keep the last value; removed votes vanish` and `change undone cancels out`.
4. **Blank or very long notes** are rejected or capped (empty → error, > 300 chars → cut). Test: Task 9, `addNote trims, caps at 300 and refuses empty text`.
5. **Two overlapping ticks** send a given summary only once. Test: Task 12, `two ticks send one summary`.

---

## Step 1: small fixes (§5.1, §5.2, §5.5, §5.6, §5.7)

### Task 1: "Tout est bon" — meals left to review

**Files:**
- Create: `src/domain/progress.ts`, `src/domain/progress.test.ts`
- Modify: `src/services/week.ts` (`TodayView.votingWeek`, `getToday`), `src/services/tick.ts` (step 2 reminder), `src/components/ui/VoteBar.tsx`, `src/app/page.tsx`, `src/app/semaine/page.tsx` (`StatusBanner`)
- Test: `src/domain/progress.test.ts`, `src/services/week.test.ts`, `src/services/tick.test.ts`, `src/components/ui/ui.test.tsx`

**Interfaces:**
- Produces: `remainingToReview(meals: { hasDish: boolean; voterIds: string[]; absentIds: string[] }[], memberId: string): number` in `src/domain/progress.ts`.
- Produces: `TodayView.votingWeek` becomes `{ weekId; status; deadlineAt; remaining: number }` (replaces `viewerHasReacted`).
- Produces: `VoteBar` props become `{ deadlineAt: Date; remaining: number; href: string; title?: string }`.

- [ ] **Step 1: Write the failing tests**

```ts
// progress.test.ts
it('counts dish meals the member neither voted on nor is absent for', () => {
  const meals = [
    { hasDish: true, voterIds: ['a'], absentIds: [] },
    { hasDish: true, voterIds: [], absentIds: ['a'] },
    { hasDish: true, voterIds: ['b'], absentIds: [] },
    { hasDish: false, voterIds: [], absentIds: [] },
  ];
  expect(remainingToReview(meals, 'a')).toBe(1);
  expect(remainingToReview(meals, 'b')).toBe(2);
});
```

In `week.test.ts`, add `getToday votingWeek.remaining drops to 0 once every meal is voted or absent`: create the draft, release it, vote 'up' with `kid1` on every meal except one, then declare `kid1` absent for that one meal's date and slot. Expect `remaining` to be 1 before the absence and 0 after.

In `tick.test.ts`, add `reminder skips members with nothing left`: `kid1` votes on every meal and `kid2` on one. Expect the reminder to be sent to `kid2`, `mum` and `dad`, and not to `kid1`.

In `ui.test.tsx`, replace the `hasReacted` VoteBar cases:
- `remaining={0}` renders "Tout est bon ✅" and no `[data-pulse]`;
- `remaining={3}` renders "Encore 3 repas à voir" and the pulse.

- [ ] **Step 2: Run to verify they fail** — `npx vitest run src/domain/progress.test.ts src/services/week.test.ts src/services/tick.test.ts src/components/ui/ui.test.tsx`. Expected: FAIL (missing module and props).

- [ ] **Step 3: Implement**
  - `remainingToReview`.
  - `getToday` computes `remaining` from the upcoming week's meals, votes and absences.
  - The tick reminder targets members whose `remainingToReview > 0`.
  - `VoteBar` copy:
    - remaining 0: title line unchanged, subtitle "Tout est bon ✅", button "Revoir";
    - otherwise subtitle "Encore N repas à voir · avant {formatDeadline}", button "Voter".
  - `StatusBanner` on `/semaine` (open week):
    - remaining 0: green (`bg-[#3E6B48]`) "Tout est bon ✅" / "Tu peux encore changer d'avis jusqu'à {formatDeadline}";
    - else the current terracotta banner with "Encore N repas à voir" under the deadline.
  - Compute the count with the same helper from `view.meals` (`hasDish: !!dish`, voterIds from `votes`, absentIds from `absent`).

- [ ] **Step 4: Run tests** — same command. Expected: PASS. Then `npm run typecheck`.

- [ ] **Step 5: Commit** — `feat(week): tell members when every meal is reviewed ("Tout est bon")`

### Task 2: Meal photo and name open the meal page

**Files:**
- Modify: `src/app/semaine/page.tsx`

- [ ] **Step 1: Implement** — Wrap the photo block (`div.relative.h-44`) and the dish name in a `next/link` to `/semaine/repas/${meal.id}`, with `aria-label="Voir {dish name}"`. Keep the 💬 link and the `ReactionBar` outside the link, so their taps don't navigate. Meals without a dish keep a non-link photo block.
- [ ] **Step 2: Verify** — `npm run typecheck && npm run build`. Expected: both succeed. Then `npm run dev`, open `/semaine`, tap a photo → meal page; tap 👍 → stays on the page.
- [ ] **Step 3: Commit** — `feat(week): tap a meal's photo to open its page`

### Task 3: BottomSheet, and locking clears undecided proposals

**Files:**
- Create: `src/components/ui/BottomSheet.tsx`
- Modify: `src/services/week.ts` (`lockWeek`), `src/app/chef/ChefControls.tsx` (`WeekButtons`), `src/app/chef/page.tsx`
- Test: `src/services/week.test.ts`, `src/components/ui/ui.test.tsx`

**Interfaces:**
- Produces: `BottomSheet({ open, onClose, title, subtitle?, children }: { open: boolean; onClose: () => void; title: string; subtitle?: string; children: React.ReactNode })`.
  - `'use client'`; a fixed overlay (`bg-ink/45`) plus a cream sheet with a grab handle, rounded top (22px), `max-h-[85vh]` scrollable, closed by the backdrop or Escape, `role="dialog"` and `aria-modal`.
  - It is reused by Tasks 4, 10 and 14.
- Produces: `lockWeek(db, weekId, bossId)` also sets `alternativeDishId` / `alternativeReason` to null on every meal of that week, in the same call, only when the status actually changed. `autoLock` therefore clears whatever it didn't accept.
- Produces: `WeekButtons({ weekId, status, pendingCount }: { …; pendingCount: number })`.

- [ ] **Step 1: Write the failing tests**
  - `week.test.ts` → `lockWeek clears pending alternatives but keeps the originals`: draft, a 👎 plus `refreshAlternative` so one meal has an alternative, `lockWeek`. Expect that meal's `alternativeDishId` to be null, its `dishId` unchanged, and `getPendingDecisions` to be empty.
  - `week.test.ts` → `absence after lock still proposes an adjustment`: lock, then declare the whole family absent for a dinner, then `refreshAlternative`. Expect `alternativeReason` to start with `NOBODY_HOME`.
  - `ui.test.tsx` → `BottomSheet renders nothing when closed and a dialog when open`.
- [ ] **Step 2: Run to verify they fail** — `npx vitest run src/services/week.test.ts src/components/ui/ui.test.tsx`
- [ ] **Step 3: Implement**
  - `lockWeek` change and `BottomSheet`.
  - In `WeekButtons`, when `pendingCount > 0`, "✅ Valider la semaine" opens a sheet:
    - title: "Il reste {n} proposition(s) en attente";
    - text: "On garde les plats prévus ?";
    - buttons: [Garder les plats prévus et valider] (calls `lockWeekAction`) and [Voir les propositions] (closes the sheet and scrolls to `#a-decider`).
  - Add `id="a-decider"` on the "À décider" section. `chef/page.tsx` passes `pendingCount` = the decisions for this week.
- [ ] **Step 4: Run tests** — PASS. Then `npm run typecheck`.
- [ ] **Step 5: Commit** — `fix(chef): locking a week drops undecided proposals and asks first`

### Task 4: Photo search and picker

**Files:**
- Modify: `src/services/photos.ts`, `src/actions/catalogue.ts`, `src/app/catalogue/CatalogueControls.tsx` (`BossDishTools`)
- Create: `src/app/catalogue/PhotoPicker.tsx`
- Test: `src/services/photos.test.ts`

**Interfaces:**
- Produces: `type PhotoResult = { url: string; thumbUrl: string; author: string; authorUrl: string; downloadLocation: string }`.
- Produces: `searchPhotos(query: string, page = 1, accessKey = process.env.UNSPLASH_ACCESS_KEY): Promise<PhotoResult[]>`. It returns 9 per page, keeps `orientation=portrait` and `content_filter=high`, and returns `[]` on no key, an error or a timeout. `findPhoto` becomes `(await searchPhotos(query, 1))[0]?.url ?? null`, with unchanged behaviour.
- Produces: `trackPhotoDownload(downloadLocation: string, accessKey = …): Promise<void>`. It does a GET on `downloadLocation` with the `Client-ID` header and logs failures without throwing.
- Produces actions (boss only):
  - `searchPhotosAction(query: string, page: number): Promise<PhotoResult[]>`;
  - `choosePhotoAction(dishId: string, photo: PhotoResult): Promise<{ ok: true } | { ok: false; error: string }>`, which saves `photoUrl = photo.url` via `updateDish`, calls `trackPhotoDownload`, and revalidates `/catalogue`, `/semaine` and `/`.

- [ ] **Step 1: Write the failing tests** (in `photos.test.ts`, using the existing fetch-stub style)
  - `searchPhotos asks for 9 per page and maps results`: stub one result `{ urls: { regular, small }, user: { name, links: { html } }, links: { download_location } }`. Expect the mapped `PhotoResult`, and the URL to contain `per_page=9` and `page=2` when page 2 is asked.
  - `searchPhotos returns [] on HTTP error`.
  - `trackPhotoDownload calls the download location with the client id`.
  - The existing `findPhoto` tests keep passing.
- [ ] **Step 2: Run to verify they fail** — `npx vitest run src/services/photos.test.ts`
- [ ] **Step 3: Implement**
  - The service, the two actions, and `PhotoPicker({ dishId, initialQuery }: { dishId: string; initialQuery: string })`.
  - The picker uses `BottomSheet` with title "Choisir une photo":
    - a query input and a search button;
    - a 3×3 grid of `thumbUrl`, each with a "par {author}" caption linking to `authorUrl`;
    - a "Plus de photos" button that loads the next page;
    - "Pas de résultat, essaie d'autres mots (en anglais, c'est souvent mieux)" when empty.
  - Tapping a photo → `choosePhotoAction`, then the sheet closes and `router.refresh()` runs.
  - In `BossDishTools`, add a "🔎 Chercher une autre photo" button that opens the picker with `initialQuery = dish.name`. Keep the URL field.
- [ ] **Step 4: Run tests** — PASS. Then `npm run typecheck && npm run build`.
- [ ] **Step 5: Commit** — `feat(catalogue): search Unsplash and pick a dish photo`

### Task 5: Discoveries made clear

**Files:**
- Modify: `src/app/catalogue/page.tsx`, `src/app/catalogue/CatalogueControls.tsx` (`AddDishes`, `OpinionButtons`), `src/services/catalogue.ts`
- Test: `src/services/catalogue.test.ts`

**Interfaces:**
- Produces: `getDiscoveryStates(db: Db): Promise<Map<string, { firstEatenOn: string | null; keepCount: number; answered: number }>>` for every dish with status `discovery`.
- Produces: `AddDishes({ status }: { status: 'classic' | 'discovery'; isBoss: boolean })`. The status comes from the tab, for parents and kids alike, except that kids on the Classics tab still add `discovery`.

- [ ] **Step 1: Write the failing test** — `getDiscoveryStates counts keep answers per discovery`: two discoveries; on the first, `setDiscoveryFeedback` with keep=true from mum, keep=true from kid1 and keep=false from kid2, plus `firstEatenOn` set. Expect `{ keepCount: 2, answered: 3, firstEatenOn }` for the first and `{ keepCount: 0, answered: 0, firstEatenOn: null }` for the second.
- [ ] **Step 2: Run to verify it fails** — `npx vitest run src/services/catalogue.test.ts`
- [ ] **Step 3: Implement** (copy verbatim from spec §5.6)
  - **Discoveries tab:**
    - an explanation card at the top: "Les découvertes, ce sont des plats nouveaux. Le menu en glisse 1 ou 2 par semaine. Après l'avoir mangé, chacun dit s'il faut le garder, et les parents décident s'il devient un classique.";
    - the add button reads "Ajouter aux découvertes", and its placeholder is "Un plat à découvrir…";
    - each card shows "Pas encore goûté", or "Goûté le {formatShortDate}, {keepCount} sur {members} veulent le garder".
  - **Under the tabs, on both:** "❤️ 👍 👎 : dis ce que tu aimes, le menu s'en sert pour choisir. Ce n'est pas un vote sur la semaine."
  - **`OpinionButtons`:** prefixed with a small label "Ton goût :".
- [ ] **Step 4: Run tests** — PASS. Then `npm run typecheck && npm run build`.
- [ ] **Step 5: Commit** — `feat(catalogue): explain discoveries; adding on the Discoveries tab adds discoveries`

---

## Step 2: instructions and habits (§5.3, §5.4)

### Task 6: Schema for notes, habits and the activity journal

**Files:**
- Modify: `src/db/schema.ts`
- Create: `drizzle/0002_*.sql` (generated)

**Interfaces:**
- Produces, in `schema.ts`:
  - `weekNotes`: `id` uuid pk; `authorId` → members (cascade); `text` text notNull; `createdAt`; `weekId` → weeks (cascade), nullable.
  - `habits`: `id` uuid pk; `weekday` text notNull (one of `WEEKDAYS`); `slot` slotEnum notNull; `text` text notNull default ''; `pinnedDishId` → dishes (set null); `createdBy` → members (set null); `updatedAt` timestamptz notNull defaultNow; unique (`weekday`, `slot`).
  - `activityKindEnum` = `['vote','comment','suggestion','absence','dish_changed','menu_redone']`.
  - `activityEvents`: `id` uuid pk; `actorId` → members (cascade) notNull; `kind` notNull; `weekId` → weeks (cascade), nullable; `mealId` → meals (set null), nullable; `payload` jsonb notNull default `{}`; `createdAt`; `summarizedAt` timestamptz, nullable. Index on (`summarizedAt`, `actorId`).
  - Types `WeekNote`, `Habit`, `ActivityEvent` (`$inferSelect`).
- Produces: `NotifyPrefs` gains `menuChanges: boolean`, default `true` in `DEFAULT_NOTIFY_PREFS`. Existing rows are covered by the `{ ...DEFAULT_NOTIFY_PREFS, ...m.notifyPrefs }` merge already in `notify`.

- [ ] **Step 1: Edit the schema, then generate** — `npm run db:generate`. Expected: a new `drizzle/0002_*.sql` creating the three tables and the enum.
- [ ] **Step 2: Verify** — `npm test && npm run typecheck`. Expected: PASS (`createTestDb` applies migrations, and the existing tests still pass).
- [ ] **Step 3: Add the toggle** — in `src/app/moi/NotifyPrefsForm.tsx`, add `{ key: 'menuChanges', label: 'Changements du menu' }` to `LABELS`.
- [ ] **Step 4: Commit** — `feat(db): week notes, habits and activity journal tables`

### Task 7: Plan guidance and pinned dishes in the planner

**Files:**
- Modify: `src/domain/planner.ts`
- Test: `src/domain/planner.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface PlanGuidance {
    notes: { author: string; role: 'boss' | 'member'; text: string }[];
    habits: { weekday: Weekday; slot: Slot; text: string; pinnedDishId: string | null }[];
  }
  ```
  `PlanInput` gains `guidance?: PlanGuidance`.
- Produces: `pinsFor(slots: PlannedSlot[], habits: PlanGuidance['habits'], catalog: CatalogDish[]): Map<string /* "date|slot" */, string /* dishId */>`. It keeps a pin only if the dish is in `catalog` and `mealCompatible(dish.kosherCategory, slot.kind)`.
- `planWeek` behaviour:
  - pinned slots are assigned first;
  - pinned dishes are removed from the pool for every other slot;
  - a pinned slot skips `fitsSlot` tag fit, variety and the once-per-week rule (the same dish may be pinned on two slots).
- `validatePlan` behaviour: for a pinned slot, it requires exactly the pinned dish and skips the `fitsSlot` / duplicate checks for it.

- [ ] **Step 1: Write the failing tests** (`planner.test.ts`, using its existing builders)
  - `pinned dish fills its slot even without the slot's tag`: pin a parve "Restes" without the `festive` tag on a `shabbat` slot. Expect it to be assigned there.
  - `pinned dish is not used elsewhere`: "Restes" is the top-scoring classic for every normal slot, pinned on Sunday dinner. Expect it on Sunday dinner only.
  - `pin to a dish missing from the catalogue is ignored`: `pinnedDishId: 'gone'`. Expect the slot filled as without the pin.
  - `same dish may be pinned on two slots`.
  - `validatePlan rejects a plan that ignores a pin` and `validatePlan accepts a pinned dish that fails tag fit`.
- [ ] **Step 2: Run to verify they fail** — `npx vitest run src/domain/planner.test.ts`
- [ ] **Step 3: Implement** — `pinsFor`, the `planWeek` pre-assignment, and the `validatePlan` exemptions as specified above.
- [ ] **Step 4: Run tests** — PASS.
- [ ] **Step 5: Commit** — `feat(planner): habits can pin a dish to a weekday slot`

### Task 8: AI reads instructions, wishes and habits

**Files:**
- Modify: `src/ai/prompts.ts` (`planPrompts`, `alternativePrompts`), `src/ai/index.ts` (`planWeek`)
- Test: `src/ai/index.test.ts`

**Interfaces:**
- Consumes: `PlanGuidance` and `pinsFor` (Task 7).
- `planPrompts` adds a block when guidance is present, and the user JSON gains `consignes` (parents' notes and habit texts, with author and day), `envies` (children's notes, with author) and `platsImposes`. The block:
  - "CONSIGNES DES PARENTS (à respecter) : …"
  - "ENVIES DES ENFANTS (à placer si possible, sans obligation) : …"
  - "HABITUDES DE LA SEMAINE : {jour} {midi/soir} : {texte}"
  - "Les règles casher et Shabbat passent toujours avant une consigne."
- `alternativePrompts` adds `habitude` (that slot's habit text) to the user JSON when there is one.
- `createAi().planWeek`, before `validatePlan`: overwrite every pinned slot in the AI's meals with the pinned dish (`pinsFor(input.slots, input.guidance?.habits ?? [], input.catalog)`). Validation then runs on the overwritten plan. Invalid → fallback (unchanged).

- [ ] **Step 1: Write the failing tests** (`index.test.ts`, with a fake `LlmClient` capturing prompts)
  - `plan prompt carries parent instructions and child wishes separately`: the guidance has a parent note "J'ai du poulet à finir" and a child note "des burgers !". Expect the captured `user` JSON to have `consignes` containing the first and `envies` containing the second.
  - `AI plan that ignores a pin is corrected, not rejected`: the fake returns a valid plan with another dish on the pinned slot. Expect `source: 'ai'` and the pinned dish on that slot.
  - `fallback plan honours pins`: client `null`. Expect the pinned dish on its slot.
- [ ] **Step 2: Run to verify they fail** — `npx vitest run src/ai/index.test.ts`
- [ ] **Step 3: Implement** — the prompts and the pin overwrite.
- [ ] **Step 4: Run tests** — PASS.
- [ ] **Step 5: Commit** — `feat(ai): planning follows parents' instructions, children's wishes and habits`

### Task 9: Notes and habits services, wired into drafting

**Files:**
- Create: `src/services/guidance.ts`, `src/services/guidance.test.ts`
- Modify: `src/services/week.ts` (`createDraft`, `regenerateWeek`, `refreshAlternative`)
- Test: `src/services/week.test.ts`

**Interfaces:**
- Produces, in `guidance.ts`:
  - `class NoteError extends Error {}`.
  - `addNote(db, authorId: string, text: string): Promise<WeekNote>`: trims and caps at 300; empty → `NoteError('Écris quelque chose')`.
  - `deleteNote(db, noteId: string, by: Member): Promise<void>`: the author, or any boss; otherwise `ForbiddenError`.
  - `listPendingNotes(db): Promise<(WeekNote & { authorName: string })[]>`, oldest first.
  - `listWeekNotes(db, weekId: string): Promise<(WeekNote & { authorName: string })[]>`.
  - `listHabits(db): Promise<Habit[]>`.
  - `saveHabit(db, input: { weekday: Weekday; slot: Slot; text: string; pinnedDishId: string | null }, by: string): Promise<void>`: upsert on (weekday, slot); text trimmed and capped at 200; a row with empty text and no pin is deleted.
  - `loadGuidance(db, weekId: string | null): Promise<PlanGuidance>`: the week's notes (if `weekId`) plus pending notes, with `role` from the author, plus all habits.
  - `consumePendingNotes(db, weekId: string): Promise<void>`.
- `createDraft`: `loadGuidance(db, existing?.id ?? null)` goes into `ai.planWeek({ …, guidance })`. After the week row exists and the meals are inserted, `consumePendingNotes(db, week.id)`.
- `regenerateWeek(db, ai, weekId, now, extra?: { text: string; authorId: string })`: if `extra.text` is non-empty, `addNote`, then set its `weekId` before re-planning. `createDraft` then picks up the week's notes plus the pending ones.
- `refreshAlternative`: passes `guidance: await loadGuidance(db, week.id)` in the `suggestAlternative` input.

- [ ] **Step 1: Write the failing tests**
  - `guidance.test.ts`:
    - `addNote trims, caps at 300 and refuses empty text`;
    - `kid cannot delete another member's note; boss can`;
    - `saveHabit upserts per weekday and slot and deletes an empty one`;
    - `loadGuidance marks parent notes as boss and kid notes as member`.
  - `week.test.ts`:
    - `createDraft consumes pending notes into the new week` (after the draft, `listPendingNotes` is empty and `listWeekNotes(week.id)` has them);
    - `regenerateWeek keeps the week's notes and adds the extra instruction`;
    - `createDraft honours a pinned habit` (a "Restes" classic is seeded and pinned on sun/dinner; expect it on that meal).
- [ ] **Step 2: Run to verify they fail** — `npx vitest run src/services/guidance.test.ts src/services/week.test.ts`
- [ ] **Step 3: Implement** — the service and the three wirings.
- [ ] **Step 4: Run tests** — PASS. Then `npm run typecheck`.
- [ ] **Step 5: Commit** — `feat(week): drafts and redos use the family's notes and habits`

### Task 10: Notes card, redo sheet, "Nos habitudes"

**Files:**
- Create: `src/actions/guidance.ts`, `src/app/semaine/NotesCard.tsx`, `src/app/chef/reglages/HabitsForm.tsx`
- Modify: `src/app/semaine/page.tsx`, `src/app/chef/ChefControls.tsx` (`WeekButtons` redo), `src/app/chef/page.tsx`, `src/app/chef/reglages/page.tsx`, `src/actions/boss.ts` (`regenerateWeekAction`)

**Interfaces:**
- Consumes: Task 9 services.
- Produces actions:
  - `addNoteAction(text: string): Promise<{ ok: true } | { ok: false; error: string }>` (any member);
  - `deleteNoteAction(noteId: string): Promise<void>`;
  - `saveHabitAction(input): Promise<{ ok: true } | { ok: false; error: string }>` (boss).
  - All of them revalidate `/semaine`, `/chef` and `/chef/reglages`.
- `regenerateWeekAction(weekId: string, extraText?: string)` passes `{ text: extraText, authorId: me.id }`.

- [ ] **Step 1: Implement the notes card** — `NotesCard({ notes, meId, isBoss })` at the bottom of `/semaine`, for everyone:
  - title "Une envie ou une consigne pour le prochain menu ?";
  - the list "{author} : {text}" with a ✕ on the notes the viewer may delete;
  - a textarea (`maxLength 300`) and a button "Ajouter".
- [ ] **Step 2: Implement the redo sheet** — "🔄 Refaire le menu" opens a `BottomSheet` (replacing `window.confirm`):
  - it lists `listWeekNotes(week.id)` plus the pending notes;
  - a textarea "Une consigne en plus ?";
  - the warning "Les avis déjà donnés seront effacés";
  - a button "Refaire le menu".

  Errors are shown as today.
- [ ] **Step 3: Implement "Nos habitudes"** — `HabitsForm` in Réglages:
  - one row per planned weekday/slot from `settings.plannedSlots`, labelled "{Jour} {midi/soir}";
  - a text input (`maxLength 200`) and a "Plat imposé" select over the active catalogue, plus "— aucun —";
  - saved per row on blur or change;
  - a warning "Ce plat ne sera pas imposé (archivé, à vérifier, ou incompatible avec ce repas)" when the pin isn't in `loadCatalog` or fails `mealCompatible(dish.kosherCategory, slotKindFor(weekday, slot, false))`.

  On the Chef page, add a link "📌 Nos habitudes" → `/chef/reglages#habitudes`.
- [ ] **Step 4: Verify** — `npm run typecheck && npm run build && npm test`. Expected: all green. Then `npm run dev`:
  - add a note as a kid link;
  - add a habit with a pinned dish;
  - "Refaire le menu" with an extra instruction;
  - check that the pinned dish is in place and the notes are listed in the sheet.
- [ ] **Step 5: Commit** — `feat(ui): notes for the next menu, redo with an instruction, habits in settings`

---

## Step 3: summaries and editing on "La semaine" (§5.8, §5.9)

### Task 11: Activity summaries (pure)

**Files:**
- Create: `src/domain/activity.ts`, `src/domain/activity.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type ActivityItem =
    | { kind: 'vote'; mealId: string; dishName: string; value: 'up' | 'down' | null; at: Date }
    | { kind: 'comment' | 'suggestion'; mealId: string; dishName: string; text: string; at: Date }
    | { kind: 'absence'; date: string; slot: Slot | null; at: Date }
    | { kind: 'dish_changed'; mealId: string; date: string; slot: Slot; from: string | null; to: string | null; at: Date }
    | { kind: 'menu_redone'; at: Date };
  export interface SummaryMessage { audience: 'reactions' | 'changes'; title: string; body: string; url: string }
  export function summarize(actorName: string, items: ActivityItem[]): SummaryMessage[];
  export function recipientsFor(
    audience: SummaryMessage['audience'],
    actor: { id: string; role: 'boss' | 'member' },
    members: { id: string; role: 'boss' | 'member' }[],
    weekStatus: 'preview' | 'open' | 'locked' | null,
  ): string[];
  ```
- `summarize` rules:
  - Votes: one per meal, the last one wins; `null` drops it.
  - `dish_changed`: one per meal, `from` = first, `to` = last; dropped when `from === to`.
  - **Reactions** (votes, comments, suggestions, absences) make one message: title "{actor} a donné son avis", body "8 👍, 2 👎, 3 commentaires" (absences: "absent·e N fois"), url `/chef`.
    - A single comment or suggestion with nothing else: title "{actor} a commenté {dishName}", body "« {text} »" (suggestion: "{actor} propose « {text} » pour {dishName}").
  - **Changes** make one message: title "Menu modifié", body "mardi → Poulet rôti, jeudi → Pizza" (`dayNameFr`; "Pas de repas" when `to` is null; `menu_redone` → "Le menu a été refait"), url `/semaine`.
- `recipientsFor` rules:
  - `reactions` → every boss except the actor;
  - `changes` → everyone except the actor, but only bosses (minus the actor) when `weekStatus === 'preview'`.

- [ ] **Step 1: Write the failing tests**
  - `vote flips keep the last value; removed votes vanish`;
  - `five comments in one session make one message`;
  - `a single late comment is spelled out` (exact title and body: "Emma a commenté Lasagnes", "« pas encore des pâtes 😩 »");
  - `change undone cancels out` (from A → B, then B → A gives no message);
  - `changes list each meal once with day names`;
  - `reactions go to bosses but not the actor`;
  - `dish change on a preview week goes to bosses only`.
- [ ] **Step 2: Run to verify they fail** — `npx vitest run src/domain/activity.test.ts`
- [ ] **Step 3: Implement** — per the rules above.
- [ ] **Step 4: Run tests** — PASS.
- [ ] **Step 5: Commit** — `feat(domain): group a member's activity into one summary`

### Task 12: Activity journal and the summary tick step

**Files:**
- Create: `src/services/activity.ts`, `src/services/activity.test.ts`
- Modify: `src/services/week.ts` (`vote`, `addComment`, `declareAbsence`, `setMealDish`, `acceptAlternative`, `regenerateWeek`), `src/actions/week.ts`, `src/actions/boss.ts`, `src/actions/absences.ts`, `src/services/tick.ts`
- Test: `src/services/activity.test.ts`, `src/services/tick.test.ts`

**Interfaces:**
- Consumes: `summarize`, `recipientsFor` (Task 11); `activityEvents` (Task 6).
- Produces:
  - `recordActivity(db, e: { actorId: string; kind: ActivityKind; weekId?: string | null; mealId?: string | null; payload: Record<string, unknown> }): Promise<void>`.
  - `sendActivitySummaries(db, now: Date, sender: Sender): Promise<string[]>`:
    - for each actor whose unsummarised rows' latest `createdAt` ≤ now − 15 min, map the rows to `ActivityItem`s (dish names resolved now), then `summarize`;
    - for each message, `notify(recipientsFor(…), audience === 'reactions' ? 'boss' : 'menuChanges', …)`;
    - set `summarizedAt` on those rows;
    - guard with `claim(db, \`activity:${actorId}:${latestEventId}\`)`, moving `claim` from `tick.ts` into `src/services/notifications.ts` as an export;
    - return one action key per actor.
- Signature changes (the actor is optional so internal callers stay valid):
  - `vote`, `addComment` and `declareAbsence` already take `memberId`, which is the actor;
  - `setMealDish(db, mealId, dishId, actorId?: string)` now returns `Promise<{ previousDishId: string | null }>`;
  - `acceptAlternative(db, mealId, actorId?: string)`;
  - `regenerateWeek(db, ai, weekId, now, extra?)` records `menu_redone` with `extra.authorId` when given.
  - `autoLock` passes no actor, so no event.
- Payloads:
  - vote `{ value }`;
  - comment / suggestion `{ text }`;
  - absence `{ date, slot }`;
  - dish_changed `{ date, slot, fromDishId, toDishId }`.
- `runTick` gets a new step 6, `summaries`, which calls `sendActivitySummaries`.

- [ ] **Step 1: Write the failing tests**
  - `activity.test.ts`:
    - `kid votes and comments are summarised to both bosses after 15 quiet minutes` (nothing at +10 min, one push per boss subscription at +16 min);
    - `activity resumed within 15 min delays the summary`;
    - `setMealDish by a boss on a locked week notifies everyone else with "Menu modifié"`;
    - `dish change on a preview week goes to the other boss only`;
    - `a member who turned off menuChanges gets no change summary`.
  - `tick.test.ts`: `two ticks send one summary`.
- [ ] **Step 2: Run to verify they fail** — `npx vitest run src/services/activity.test.ts src/services/tick.test.ts`
- [ ] **Step 3: Implement**
  - `recordActivity`, the service wiring and `sendActivitySummaries`.
  - Pass `me.id` as the actor from `setMealDishAction`, `acceptAlternativeAction` and `regenerateWeekAction`.
  - `setMealDishAction` returns `{ previousDishId }`.
- [ ] **Step 4: Run tests** — `npm test`. Expected: PASS. Then `npm run typecheck`.
- [ ] **Step 5: Commit** — `feat(notifications): one summary per burst of activity, both ways`

### Task 13: "Cette semaine / Semaine prochaine" switch

**Files:**
- Modify: `src/services/week.ts`, `src/app/semaine/page.tsx`
- Test: `src/services/week.test.ts`

**Interfaces:**
- Produces: `getWeekTabs(db, now: Date, viewer: Member): Promise<{ current: string | null; next: string | null; defaultId: string | null }>`.
  - `current` = the week containing today (not preview, or preview for a boss).
  - `next` = the following week if visible to the viewer.
  - `defaultId` = whatever `getActiveWeekId` returns today. Keep `getActiveWeekId` for the Chef page.
- `/semaine` reads `searchParams.semaine` (`'cette'` | `'prochaine'`). When both ids exist, it renders a two-tab switch styled like the catalogue tabs, "Cette semaine" / "Semaine prochaine", defaulting to `defaultId`.

- [ ] **Step 1: Write the failing test** — `getWeekTabs returns both weeks during the weekend overlap`: a locked current week plus an open next week; `now` on Saturday. Expect both ids, with `defaultId` = next. A kid with a next week still in preview gets `next: null`.
- [ ] **Step 2: Run to verify it fails** — `npx vitest run src/services/week.test.ts`
- [ ] **Step 3: Implement** — `getWeekTabs` and the switch.
- [ ] **Step 4: Run tests** — PASS. Then `npm run typecheck && npm run build`.
- [ ] **Step 5: Commit** — `feat(week): switch between this week and next week`

### Task 14: Editing on "La semaine" (mockup B)

**Files:**
- Create: `src/app/semaine/EditMealSheet.tsx`, `src/app/semaine/UndoToast.tsx`
- Modify: `src/app/semaine/page.tsx`, `src/actions/boss.ts`, `src/app/chef/page.tsx`, `src/app/chef/ChefControls.tsx` (remove `ChangeDish`)

**Interfaces:**
- Consumes: `setMealDishAction(mealId, dishId): Promise<{ previousDishId: string | null }>` (Task 12); `BottomSheet` (Task 3); `fitsSlot` (domain, client-safe).
- Produces: `aiIdeaAction(mealId: string): Promise<{ dishId: string; name: string; photoUrl: string | null; reason: string } | null>` (boss). It calls `ai.suggestAlternative` with the same inputs as `refreshAlternative` (excluding dishes already in the week, guidance included) and **does not persist anything**.
- Produces: `EditMealSheet({ meal, currentDish, options })`.
  - `meal`: `{ id, date, slot, kind, presentMemberIds }`.
  - `options`: `{ id, name, photoUrl, tags, prepMinutes, status, kosherCategory, opinions, lastEatenOn }[]`, the active catalogue minus dishes already used in the week, passed once from the page.

- [ ] **Step 1: Implement the pill and the sheet** — For bosses, a "✏️ Changer" pill on each card (top-right, cream, outside the photo link) opens `EditMealSheet`:
  - title "{Jour} {midi/soir}", subtitle "Remplacer « {dish} » par…";
  - a search input filtering by name over all `options`;
  - chips: "Pour ce créneau" (default: `fitsSlot`), "Rapide" (`quick` tag or ≤ 30 min), "Léger" (`light` tag), "Découvertes" (status discovery). Each chip is always intersected with `fitsSlot`, except search, which shows everything;
  - a 3-column photo grid (`DishPhoto variant="thumb"`), with the first tile "✨ Une idée de l'IA" → `aiIdeaAction`. Its result appears as a highlighted tile with the reason, and only a tap applies it;
  - footer: "🚪 Pas de repas" and "Voir la fiche" (link to the meal page).
- [ ] **Step 2: Implement apply and undo** — A tap → `setMealDishAction`, close the sheet, `router.refresh()`, then show `UndoToast`: "{Jour} → {name}. La famille sera prévenue. **Annuler**". The toast lasts 6 s; "Annuler" calls `setMealDishAction(mealId, previousDishId)`. The summary later cancels out (Task 11).
- [ ] **Step 3: Clean up the Chef page**
  - Remove the "Toute la semaine" list and `ChangeDish`.
  - Add a card "✏️ Modifier le menu → La semaine" linking to `/semaine?semaine=…` for the shown week.
  - Keep "Qui a réagi", "À décider", lock / send / redo, and "📌 Nos habitudes".
- [ ] **Step 4: Verify** — `npm run typecheck && npm run build && npm test`. Expected: all green. Then `npm run dev` with a boss link:
  - change a meal on a locked week and check the "Modifié" badge;
  - undo within 6 s;
  - try "Une idée de l'IA";
  - check that a kid link shows no pill.
- [ ] **Step 5: Commit** — `feat(week): parents change a meal straight from "La semaine"`

### Task 15: End-to-end check

- [ ] **Step 1: Run** — `npm test && npm run typecheck && npm run build`. Expected: all green.
- [ ] **Step 2: Walk the eight feedback points** with `npm run dev`, a boss link and a kid link. Check each:
  1. A photo opens the meal page.
  2. "Tout est bon" appears after reviewing every meal.
  3. Notes and redo with an instruction work.
  4. A habit with "Restes" is honoured.
  5. Kid activity → one summary after 15 min (trigger the tick by hand with `curl -H "Authorization: Bearer $CRON_SECRET" localhost:3000/api/cron/tick`).
  6. The photo picker works.
  7. The Discoveries tab copy and the add-as-discovery behaviour are right.
  8. Locking asks about pending proposals; editing on "La semaine" notifies the kids.
- [ ] **Step 3: Write down** anything found and fixed in the commit message; commit if there were changes.
