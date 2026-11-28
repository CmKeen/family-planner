# Family Menu: M1 "First Real Week" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and deploy the M1 version of Family Menu, a private PWA that lets one family of four run a full real week: AI-drafted menu → reactions before a deadline → boss locks → "today" screen. Kosher and Shabbat rules are enforced throughout.

**Architecture:** A single Next.js App Router app on Vercel. Pure domain modules (kosher rules, week slots, planner) sit at the core with no I/O, so they're fully unit-tested. A thin service layer (Drizzle + Postgres) wraps them. Server actions and route handlers expose them to the UI. AI sits behind a provider interface with a rule-based fallback. All time-based work runs through one idempotent `/api/cron/tick` endpoint, hit every 15 minutes by an external free scheduler.

**Tech Stack:** Next.js (latest stable, App Router) · TypeScript strict · Tailwind CSS · Drizzle ORM + Neon Postgres (`@neondatabase/serverless`) · PGlite for tests · Zod · Vitest · Playwright (one smoke test) · `web-push` · `@serwist/next` (service worker) · `next/font` (Fraunces + Inter) · DeepSeek (OpenAI-compatible HTTP) · Gemini (`@google/genai`) · Unsplash API for photos.

**Spec:** `docs/superpowers/specs/2026-11-28-family-menu-design.md` (copied into the new repo in Task 0). Mockup: `docs/superpowers/specs/2026-11-28-family-menu-today-mockup.html`, option 1.

## Global Constraints

- New repo at `C:\Users\olivi\projects\family-menu`; the old `family-planner` repo is reference only and is not modified (except this plan/spec).
- **French-only UI.** All user-facing strings in French, written directly (no i18n library).
- Kosher is a **hard rule**: no dish with a forbidden ingredient or mixing meat and dairy may ever be stored as active or placed in a meal. Poultry = meat. Fish-with-meat is blocked only if `settings.forbidFishWithMeat` (default `false`).
- Friday dinner = Shabbat (festive, meat); Saturday lunch = keeps warm; Saturday dinner = simple (or not planned per setting). No cooking Saturday.
- Two bosses (mother + father) with identical rights; two members (kids) without.
- All times configured and displayed in `Europe/Brussels`; stored as UTC `timestamptz`.
- Defaults: draft Friday 18:00, deadline Sunday 18:00, week Monday→Sunday, 2 discoveries/week (0–3), variety 2 weeks, planned slots = dinner every day + lunch Wed/Sat/Sun, "tonight" notification 17:00.
- AI-suggested discoveries get a **search link** (`https://www.marmiton.org/recettes/recherche.aspx?aqt=<encoded name>`), never an AI-written URL.
- No `console.log` in app code; use a tiny `log` helper (`src/lib/log.ts`) wrapping `console.info/warn/error` with JSON context.
- Free tier everything. Secrets only in env vars: `DATABASE_URL`, `DEEPSEEK_API_KEY`, `GEMINI_API_KEY`, `UNSPLASH_ACCESS_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET`, `APP_URL`.
- Every task: `npm run typecheck && npm test` green before commit. Conventional commits.

## Review Focus

1. **DST and timezone:** draft, deadline and "tonight" times must fire at Brussels wall-clock time, including on the last Sunday of March/October. Pinned in Task 10 (`fires at 18:00 Brussels across DST change`).
2. **The AI returns garbage:** unknown dish ids, a non-kosher dish, a slot left out, invalid JSON, a timeout. The result must be rejected and the fallback planner used, with nothing broken stored. Pinned in Task 5 (`rejects AI plan with unknown dish id`, `rejects AI plan placing dairy dish on shabbat dinner`, `falls back on timeout`).
3. **The catalogue is too small** for the constraints: no keeps-warm dish, or fewer dishes than slots under the variety rule. The planner relaxes variety first, then leaves the slot empty with a reason. It never relaxes kosher or crashes. Pinned in Task 4 (`relaxes variety when catalogue is small`, `leaves saturday lunch empty with reason when no keeps_warm dish`).
4. **Double or overlapping cron ticks:** must never create two drafts for the same week or send the same notification twice. Pinned in Task 10 (`two ticks create one draft`, `reminder sent once`).
5. **Dead push subscriptions:** a 404/410 from the push service deletes the subscription and doesn't block other members. Pinned in Task 9 (`removes subscription on 410 and continues`).

Also pinned: reacting to a locked week is refused (Task 8 `rejects vote after lock`), and a non-boss calling boss actions gets 403 (Task 6 `requireBoss rejects member`).

---

## File Structure

```
family-menu/
├── CLAUDE.md                         # short project rules (French UI, kosher hard rule, commands)
├── docs/superpowers/{specs,plans}/   # copied spec, mockup, this plan
├── drizzle/                          # generated migrations
├── drizzle.config.ts
├── public/{manifest.webmanifest, icons/}
├── e2e/smoke.spec.ts
└── src/
    ├── app/
    │   ├── layout.tsx                # fonts, theme, SW registration
    │   ├── page.tsx                  # Today screen
    │   ├── m/[token]/route.ts        # identity link → cookie → redirect /
    │   ├── semaine/page.tsx          # week voting screen
    │   ├── semaine/repas/[mealId]/page.tsx   # meal detail: comment/suggest/absent
    │   ├── chef/page.tsx             # boss view (alternatives, edit, lock)
    │   ├── chef/reglages/page.tsx    # settings
    │   ├── catalogue/page.tsx        # list + add dishes + opinions
    │   ├── decouverte/[dishId]/page.tsx      # "make it a classic?"
    │   ├── absences/page.tsx         # declare absences / busy evenings
    │   ├── api/cron/tick/route.ts
    │   ├── api/push/subscribe/route.ts
    │   └── sw.ts                     # service worker (serwist + push handler)
    ├── db/{schema.ts, client.ts, test-db.ts}
    ├── domain/                       # PURE, no I/O
    │   ├── types.ts
    │   ├── kosher.ts
    │   ├── slots.ts
    │   ├── planner.ts
    │   └── time.ts
    ├── ai/{provider.ts, deepseek.ts, gemini.ts, fallback.ts, prompts.ts, schemas.ts, index.ts}
    ├── services/{identity.ts, settings.ts, catalogue.ts, photos.ts, week.ts, push.ts, tick.ts}
    ├── actions/{catalogue.ts, week.ts, boss.ts, absences.ts, discovery.ts}   # server actions
    ├── components/                   # design system + screens
    │   ├── ui/{GlassCard.tsx, VoteBar.tsx, MemberFaces.tsx, DishPhoto.tsx, ReactionBar.tsx, Badge.tsx}
    │   └── ...
    ├── lib/{log.ts, env.ts}
    └── scripts/setup-family.ts
```

Tests live next to code as `*.test.ts`. Service tests use `createTestDb()` (PGlite + migrations).

---

### Task 0: Scaffold the repo

**Files:**
- Create: the whole skeleton via `create-next-app`, plus `CLAUDE.md`, `src/lib/log.ts`, `src/lib/env.ts`, `vitest.config.ts`, `docs/superpowers/...` (copied)
- Test: `src/lib/env.test.ts`

**Interfaces:**
- Produces: `env` (Zod-parsed object, all keys from Global Constraints; AI/Unsplash/VAPID keys optional), `log.info|warn|error(msg: string, ctx?: Record<string, unknown>)`.

- [ ] **Step 1:** `cd C:\Users\olivi\projects && npx create-next-app@latest family-menu --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm`, then `git init` (if not done) and the first commit.
- [ ] **Step 2:** Install: `npm i drizzle-orm @neondatabase/serverless zod web-push @google/genai @serwist/next` and `npm i -D drizzle-kit @electric-sql/pglite vitest @vitejs/plugin-react vite-tsconfig-paths @playwright/test @types/web-push tsx`. Add scripts: `test` (`vitest run`), `typecheck` (`tsc --noEmit`), `db:generate`, `db:migrate`, `setup:family` (`tsx src/scripts/setup-family.ts`).
- [ ] **Step 3: Failing test** `env.test.ts`: `parseEnv({DATABASE_URL:'postgres://x', CRON_SECRET:'s', APP_URL:'http://localhost:3000'})` succeeds; `parseEnv({})` throws mentioning `DATABASE_URL`.
- [ ] **Step 4:** Implement `parseEnv(raw: Record<string,string|undefined>)` and `export const env = parseEnv(process.env)` (lazy getter so tests don't need real env). Run `npm test`: PASS.
- [ ] **Step 5:** Copy the spec, mockup and this plan into `docs/superpowers/`. Write a `CLAUDE.md` of at most 40 lines: purpose, the three objectives, the global constraints above, and the commands. Add `.superpowers/` and `.env*` to `.gitignore`.
- [ ] **Step 6:** `npm run typecheck && npm test && npm run build`: all green. Commit `chore: scaffold family-menu`.

### Task 1: Database schema

**Files:**
- Create: `src/db/schema.ts`, `src/db/client.ts`, `src/db/test-db.ts`, `drizzle.config.ts`, `drizzle/*`
- Test: `src/db/schema.test.ts`

**Interfaces:**
- Produces: Drizzle tables and inferred types. `db` (Neon HTTP client). `createTestDb(): Promise<Db>` (PGlite with migrations applied). `type Db` is the shared type for both.

Tables (snake_case columns; enums as Postgres enums):
- `members`: id uuid pk, name text, role `boss|member`, token_hash text unique, color text, notify_prefs jsonb default `{"menuReady":true,"reminder":true,"tonight":true,"discovery":true,"boss":true}`, created_at.
- `dishes`: id uuid, name text, description text, photo_url text null, recipe_url text null, prep_minutes int, kosher_category `meat|dairy|parve`, tags text[] (values: `quick, vegetarian, light, comfort, festive, keeps_warm, summer, winter, fish`), status `classic|discovery|archived`, source `manual|ai|import`, adaptation_note text null, created_by uuid null fk members, first_eaten_on date null, created_at. Unique index on `lower(name)`.
- `dish_opinions`: member_id, dish_id, value `love|like|dislike`; pk (member_id, dish_id).
- `weeks`: id uuid, start_date date unique (always a Monday), status `preview|open|locked`, deadline_at timestamptz, locked_at null, locked_by null.
- `meals`: id uuid, week_id fk, date date, slot `lunch|dinner`, kind `normal|quick|shabbat|keeps_warm|simple`, dish_id null, empty_reason text null, alternative_dish_id null, alternative_reason text null, changed_at null; unique (week_id, date, slot).
- `votes`: meal_id, member_id, value `up|down`, updated_at; pk (meal_id, member_id).
- `comments`: id, meal_id, member_id, kind `comment|suggestion`, text, created_at.
- `absences`: id, member_id, date, slot `lunch|dinner` null (= whole day), note text null; unique (member_id, date, slot).
- `busy_evenings`: date pk, note text null, created_by.
- `discovery_feedback`: dish_id, member_id, keep boolean; pk both.
- `push_subscriptions`: id, member_id, endpoint unique, p256dh, auth, created_at.
- `notification_log`: key text pk, sent_at.
- `settings`: id int pk check (id = 1), data jsonb. Shape = `Settings` from Task 3.

- [ ] **Step 1: Failing test** `schema.test.ts`: with `createTestDb()`, insert a member and a dish, then read them back. Inserting a second dish named `"Tacos"` after `"tacos"` throws (unique on lower). Inserting two meals with the same (week, date, slot) throws.
- [ ] **Step 2:** Run it: FAIL (no schema).
- [ ] **Step 3:** Write the schema and `drizzle.config.ts`, run `npm run db:generate`, and implement `createTestDb()` with `drizzle-orm/pglite` + `migrate()` from the `drizzle/` folder.
- [ ] **Step 4:** `npm test`: PASS. Commit `feat(db): schema and test database`.

### Task 2: Kosher rules (pure)

**Files:**
- Create: `src/domain/types.ts`, `src/domain/kosher.ts`
- Test: `src/domain/kosher.test.ts`

**Interfaces:**
- Produces:
  - `type KosherCategory = 'meat'|'dairy'|'parve'`
  - `interface DishFacts { name: string; ingredients: string[]; kosherCategory: KosherCategory; tags: string[] }`
  - `interface KosherRules { forbiddenIngredients: string[]; forbidFishWithMeat: boolean }`
  - `DEFAULT_FORBIDDEN_INGREDIENTS: string[]`: porc, lard, lardons, bacon, jambon, chorizo, saucisson, gélatine de porc, crevette, gambas, moule, huître, coquille Saint-Jacques, crabe, homard, langoustine, calamar, poulpe, seiche, écrevisse, anguille, poisson-chat, silure, lotte, requin, esturgeon, espadon, lapin, cheval, escargot, grenouille.
  - `checkKosher(d: DishFacts, rules: KosherRules): { ok: true } | { ok: false; violations: KosherViolation[] }`, where `KosherViolation = { kind: 'forbidden_ingredient'; ingredient: string } | { kind: 'meat_dairy_mix' } | { kind: 'fish_meat_mix' }`
  - `mealCompatible(dishCategory: KosherCategory, slotKind: SlotKind): boolean`: `shabbat` requires `meat`; all others accept any.

- [ ] **Step 1: Failing tests:**
  - `flags lardons as forbidden`: ingredients `['pâtes','lardons','crème']` → violations contain `{kind:'forbidden_ingredient', ingredient:'lardons'}`.
  - `matching is accent- and case-insensitive and whole-word`: `'Crevettes roses'` is flagged; `'crème'` doesn't match a forbidden `'cre'`; `'porcini'` (mushroom) is **not** flagged as `porc`.
  - `flags meat-dairy mix`: category `meat` with ingredient `'beurre'` or `'parmesan'` or `'crème fraîche'` → `meat_dairy_mix`. Keep a `DAIRY_MARKERS` list: lait, beurre, crème, fromage, parmesan, mozzarella, gruyère, emmental, feta, ricotta, yaourt, mascarpone, comté, cheddar, burrata.
  - `poultry counts as meat`: category `meat`, name `'Poulet à la crème'`, ingredient `'crème'` → `meat_dairy_mix`.
  - `plant cream is fine with meat`: ingredient `'crème végétale'` / `'crème de coco'` / `'lait de coco'` → ok.
  - `fish with meat allowed by default, blocked when rule on`.
  - `shabbat slot requires meat`: `mealCompatible('dairy','shabbat') === false`, `mealCompatible('meat','shabbat') === true`, `mealCompatible('dairy','normal') === true`.
- [ ] **Step 2:** Run: FAIL.
- [ ] **Step 3:** Implement with a `normalize()` (NFD, strip diacritics, lowercase) and whole-word matching that allows a plural `s`/`x`. Exclude the `végétale|de coco|d'avoine|de soja|d'amande` qualifiers from dairy markers.
- [ ] **Step 4:** PASS. Commit `feat(domain): kosher rules`.

### Task 3: Settings, time and week slots (pure)

**Files:**
- Create: `src/domain/time.ts`, `src/domain/slots.ts`, `src/services/settings.ts`
- Test: `src/domain/slots.test.ts`, `src/domain/time.test.ts`, `src/services/settings.test.ts`

**Interfaces:**
- Produces:
  - `type Weekday = 'mon'|'tue'|'wed'|'thu'|'fri'|'sat'|'sun'`; `type Slot = 'lunch'|'dinner'`; `type SlotKind = 'normal'|'quick'|'shabbat'|'keeps_warm'|'simple'`
  - `interface Settings { plannedSlots: Record<Weekday, { lunch: boolean; dinner: boolean }>; draftAt: { day: Weekday; time: string }; deadlineAt: { day: Weekday; time: string }; discoveriesPerWeek: number; bossPreview: boolean; autoLock: boolean; varietyWeeks: number; forbiddenIngredients: string[]; forbidFishWithMeat: boolean; saturdayDinner: 'simple'|'none'; tonightNotifyTime: string; aiProvider: 'deepseek'|'gemini'|'none'; timezone: 'Europe/Brussels' }`
  - `DEFAULT_SETTINGS: Settings` (values from Global Constraints; `aiProvider: 'deepseek'`, `bossPreview: false`, `autoLock: false`)
  - `SettingsSchema` (Zod; `discoveriesPerWeek` int 0–3; times `HH:mm`)
  - `time.ts`: `brusselsToUtc(date: string /*YYYY-MM-DD*/, time: string): Date`, `utcToBrusselsDate(d: Date): string`, `nextWeekStart(now: Date): string` (the Monday after the current Brussels week), `occurrenceInWeek(weekStart: string, day: Weekday, time: string, which: 'before'|'same'): Date`. The draft and deadline belong to the week **before** `weekStart`, so the draft for week W is Friday of W-1.
  - `slots.ts`: `interface PlannedSlot { date: string; weekday: Weekday; slot: Slot; kind: SlotKind; presentMemberIds: string[] }` and `buildSlots(input: { weekStart: string; settings: Settings; memberIds: string[]; absences: { memberId: string; date: string; slot: Slot|null }[]; busyDates: string[] }): PlannedSlot[]`
  - `settings.ts`: `getSettings(db: Db): Promise<Settings>` (returns defaults if no row), `updateSettings(db, patch: Partial<Settings>): Promise<Settings>` (validates the merged result).

Slot kind rules (in this priority): Friday dinner → `shabbat`; Saturday lunch → `keeps_warm`; Saturday dinner → `simple` (omitted if `saturdayDinner==='none'`); a dinner on a busy date → `quick`; otherwise `normal`. A slot with zero present members is **omitted**.

- [ ] **Step 1: Failing tests:**
  - `default settings plan 10 slots`: 7 dinners + Wed/Sat/Sun lunch, for 4 members, no absences.
  - `friday dinner is shabbat, saturday lunch keeps_warm, saturday dinner simple`.
  - `saturdayDinner none removes the slot`.
  - `busy date makes dinner quick but not shabbat`: busy Friday stays `shabbat`.
  - `slot omitted when everyone is absent` (whole-day absences of all 4 on Tue → no Tue dinner).
  - `partial absence lists present members only`.
  - `time`: `brusselsToUtc('2026-07-03','18:00')` → `2026-07-03T16:00:00Z`; `brusselsToUtc('2026-12-04','18:00')` → `17:00Z`. The draft for week starting `2027-03-29` is `2027-03-26T17:00Z` (Friday before the DST change), and its deadline is `2027-03-28T16:00Z` (the Sunday of the change, 18:00 CEST).
  - `updateSettings rejects discoveriesPerWeek 5`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement `time.ts` with `Intl.DateTimeFormat` offset lookup (no date library), then `slots.ts` and `settings.ts`. **Step 4:** PASS. Commit `feat(domain): settings, time and week slots`.

### Task 4: Rule-based planner (pure fallback and validator)

**Files:**
- Create: `src/domain/planner.ts`
- Test: `src/domain/planner.test.ts`

**Interfaces:**
- Consumes: `PlannedSlot`, `Settings`, `mealCompatible`.
- Produces:
  - `interface CatalogDish { id: string; name: string; status: 'classic'|'discovery'; kosherCategory: KosherCategory; tags: string[]; prepMinutes: number; opinions: Record<string /*memberId*/, 'love'|'like'|'dislike'>; lastEatenOn: string|null }`
  - `interface PlanInput { slots: PlannedSlot[]; catalog: CatalogDish[]; settings: Settings; seed: number }`
  - `interface PlanAssignment { date: string; slot: Slot; dishId: string|null; emptyReason?: string }`
  - `planWeek(input: PlanInput): PlanAssignment[]`: deterministic for a given seed.
  - `validatePlan(input: PlanInput, plan: PlanAssignment[]): { ok: true } | { ok: false; errors: string[] }`: used to vet AI plans in Task 5.
  - `scoreDish(dish: CatalogDish, slot: PlannedSlot): number`: exported for `suggestAlternativeFallback`.
  - `suggestAlternativeFallback(input: PlanInput & { date: string; slot: Slot; excludeDishIds: string[] }): string|null`

Rules (hard = never broken, soft = scored):
- Hard: the dish fits the slot kind (`shabbat` → `meat` + tag `festive`; `keeps_warm` → tag `keeps_warm`; `quick` → tag `quick` or `prepMinutes <= 30`; `simple` → tag `quick` or `light`, or `prepMinutes <= 20`). Discoveries never go on `quick`, `keeps_warm` or `simple`. No dish appears twice in one week. A dish disliked by **every** present member is excluded.
- Soft: love +3, like +1, dislike −4 per present member; dishes eaten within `varietyWeeks` −10 (relaxed, meaning ignored, if it would otherwise leave the slot empty); Friday pair balance: if the `shabbat` dish has `prepMinutes > 60`, prefer a `keeps_warm` dish with `prepMinutes <= 45` for Saturday lunch.
- Exactly `min(settings.discoveriesPerWeek, eligible discovery slots, available discoveries)` discoveries, placed on the highest-scoring eligible `normal` slots.
- Order of filling: constrained slots first (shabbat, keeps_warm, simple, quick), then normal.

- [ ] **Step 1: Failing tests** (build a fixture catalogue of about 15 dishes with tags in the test file):
  - `assigns every slot when catalogue is sufficient` and `validatePlan` returns ok.
  - `shabbat gets a festive meat dish`.
  - `saturday lunch gets keeps_warm`.
  - `no discovery on quick or keeps_warm slots` and `places exactly 2 discoveries`.
  - `avoids a dish all present members dislike`; `picks parents' favourite when kids absent` (a dish loved by both parents and disliked by both kids wins on a slot where the kids are absent).
  - `respects variety`: a dish eaten 5 days ago isn't chosen when alternatives exist.
  - `relaxes variety when catalogue is small` (Review Focus 3).
  - `leaves saturday lunch empty with reason when no keeps_warm dish`: `emptyReason` = `'Aucun plat « garde au chaud » dans le catalogue'`.
  - `deterministic for same seed`.
  - `validatePlan reports unknown dish id, duplicate dish, dairy on shabbat`.
  - `suggestAlternativeFallback excludes the current dish and fits the slot`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement greedy filling with a seeded PRNG (mulberry32) for tie-breaks. **Step 4:** PASS. Commit `feat(domain): rule-based planner and validator`.

### Task 5: AI providers with fallback

**Files:**
- Create: `src/ai/provider.ts`, `src/ai/schemas.ts`, `src/ai/prompts.ts`, `src/ai/deepseek.ts`, `src/ai/gemini.ts`, `src/ai/fallback.ts`, `src/ai/index.ts`
- Test: `src/ai/index.test.ts`, `src/ai/deepseek.test.ts`

**Interfaces:**
- Consumes: `PlanInput`, `validatePlan`, `planWeek`, `suggestAlternativeFallback`, `checkKosher`.
- Produces:
  - `interface LlmClient { completeJson(system: string, user: string, timeoutMs: number): Promise<unknown> }`, implemented by `deepseekClient(apiKey)` (POST `https://api.deepseek.com/chat/completions`, model `deepseek-chat`, `response_format: {type:'json_object'}`) and `geminiClient(apiKey)` (model `gemini-2.5-flash` or current free-tier flash, JSON mime type).
  - `interface DishEnrichment { name: string; description: string; ingredients: string[]; kosherCategory: KosherCategory; tags: string[]; prepMinutes: number; adaptation: { changed: boolean; note: string|null }; rejected: { reason: string } | null }`
  - `getAi(settings: Settings): Ai`, where `interface Ai { planWeek(input: PlanInput): Promise<{ plan: PlanAssignment[]; source: 'ai'|'fallback' }>; enrichDish(name: string, rules: KosherRules, context?: { sourceText?: string }): Promise<DishEnrichment>; suggestAlternative(input: PlanInput & { date: string; slot: Slot; excludeDishIds: string[]; reasons: string[] }): Promise<{ dishId: string|null; reason: string; source: 'ai'|'fallback' }>; suggestDiscoveries(input: { catalog: CatalogDish[]; count: number; rules: KosherRules }): Promise<DishEnrichment[]> }`
  - Every AI result is Zod-parsed. Plans go through `validatePlan`. Enrichments go through `checkKosher` on the AI-returned ingredients: if that fails, the AI's `adaptation` must have fixed it, otherwise the result becomes `rejected`. Any parse, validation or HTTP failure, or a timeout (`20_000` ms for plans, `15_000` for others), logs a warning and returns the fallback. `aiProvider: 'none'` always uses the fallback. Fallback `enrichDish` returns `{ name, description: '', ingredients: [], kosherCategory: 'parve', tags: [], prepMinutes: 45, adaptation:{changed:false,note:null}, rejected:null }` and marks the dish as needing manual review via an empty description.
- Prompts (`prompts.ts`) are in French. They include the kosher rules verbatim, the slot kinds and their meaning (Shabbat dinner festive and meat, Saturday lunch keeps hot for hours on a warming plate, Friday load balance), the catalogue as compact JSON (id, name, tags, category, opinions by member name, lastEatenOn), and the instruction to return **only catalogue ids**.

- [ ] **Step 1: Failing tests** with a fake `LlmClient`:
  - `uses AI plan when valid` → `source:'ai'`.
  - `rejects AI plan with unknown dish id` → fallback (Review Focus 2).
  - `rejects AI plan placing dairy dish on shabbat dinner` → fallback.
  - `falls back on invalid JSON` and `falls back on timeout` (a fake that never resolves; use fake timers).
  - `provider none never calls the client`.
  - `enrichDish adapts lardons recipe`: the fake returns ingredients with `lardons de dinde` and `adaptation.changed:true` → passes `checkKosher` and the result is kept.
  - `enrichDish rejects when AI keeps a forbidden ingredient` → `rejected.reason` is set.
  - `deepseek client sends json_object and parses content` (mock `fetch`).
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. Commit `feat(ai): providers with validation and fallback`.

### Task 6: Identity (personal links, bosses)

**Files:**
- Create: `src/services/identity.ts`, `src/app/m/[token]/route.ts`, `src/scripts/setup-family.ts`
- Test: `src/services/identity.test.ts`

**Interfaces:**
- Produces:
  - `createMember(db, { name: string; role: 'boss'|'member'; color: string }): Promise<{ member: Member; token: string }>` (token = 32 random bytes base64url; stores the sha256 hash)
  - `memberFromToken(db, token: string): Promise<Member|null>`
  - `regenerateToken(db, memberId: string): Promise<string>`
  - `getCurrentMember(): Promise<Member|null>` (reads the cookie `fm_token`, httpOnly, secure, sameSite lax, maxAge 400 days)
  - `requireMember(): Promise<Member>` (throws `UnauthorizedError`) and `requireBoss(): Promise<Member>` (throws `ForbiddenError`)
  - Route `GET /m/[token]`: valid → set cookie, redirect `/`; invalid → a French page "Lien invalide, demande un nouveau lien à papa ou maman."
  - `npm run setup:family -- "Maman:boss" "Papa:boss" "Prénom:member" "Prénom:member"` → prints 4 links `${APP_URL}/m/<token>`. Idempotent per name (it refuses if the name exists unless `--regenerate`).

- [ ] **Step 1: Failing tests:** `token round-trips to member`; `stored hash is not the token`; `regenerate invalidates old token`; `requireBoss rejects member` (call with an injected member resolver); `requireBoss accepts either boss`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. Make `requireBoss`/`requireMember` accept an optional resolver for tests. **Step 4:** PASS. Commit `feat(identity): personal links and boss role`.

### Task 7: Catalogue service and photos

**Files:**
- Create: `src/services/catalogue.ts`, `src/services/photos.ts`, `src/actions/catalogue.ts`
- Test: `src/services/catalogue.test.ts`, `src/services/photos.test.ts`

**Interfaces:**
- Consumes: `getAi`, `checkKosher`, `getSettings`.
- Produces:
  - `addDishesByName(db, ai: Ai, names: string[], opts: { status: 'classic'|'discovery'; createdBy: string }): Promise<{ added: Dish[]; rejected: { name: string; reason: string }[]; duplicates: string[] }>` (it splits pasted text on newlines/commas and trims; the action layer does that before calling)
  - `addAiDiscoveries(db, ai, count: number): Promise<Dish[]>`: `source:'ai'`, `recipe_url` = Marmiton search link
  - `setOpinion(db, memberId, dishId, value|null)`, `archiveDish(db, dishId)`, `promoteToClassic(db, dishId)`, `updateDish(db, dishId, patch)`
  - `loadCatalog(db, { forDate: string }): Promise<CatalogDish[]>` (computes `lastEatenOn` from locked weeks' meals)
  - `findPhoto(query: string): Promise<string|null>` (Unsplash `search/photos`, `orientation=portrait`, query = dish name + " plat"; null on error or when there's no key)
  - Server actions in `actions/catalogue.ts` call `requireMember` (add, opinion) or `requireBoss` (archive, promote, edit) and `revalidatePath('/catalogue')`.

- [ ] **Step 1: Failing tests:** `adds enriched classics with photo` (fake Ai + fake photo finder injected); `skips duplicates case-insensitively`; `rejected enrichment is reported, not stored`; `adapted dish stores adaptation_note`; `ai discoveries get marmiton search url`; `loadCatalog computes lastEatenOn from locked weeks only`; `findPhoto returns null without key`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. Inject the photo finder as a parameter with a default. **Step 4:** PASS. Commit `feat(catalogue): add, enrich, opinions, photos`.

### Task 8: Week lifecycle service

**Files:**
- Create: `src/services/week.ts`, `src/actions/week.ts`, `src/actions/boss.ts`, `src/actions/absences.ts`
- Test: `src/services/week.test.ts`

**Interfaces:**
- Consumes: `buildSlots`, `getAi`, `loadCatalog`, `getSettings`, `occurrenceInWeek`.
- Produces (all take `db` first; boss checks happen in the actions):
  - `createDraft(db, ai, weekStart: string, now: Date): Promise<Week>`: no-op returning the existing week if one exists (Review Focus 4; enforced by the unique `start_date` + `onConflictDoNothing`). Status = `preview` if `bossPreview`, else `open`. `deadline_at` from settings.
  - `releaseWeek(db, weekId)`: `preview` → `open`
  - `vote(db, mealId, memberId, value: 'up'|'down'|null)`
  - `addComment(db, mealId, memberId, kind: 'comment'|'suggestion', text)`
  - `declareAbsence(db, memberId, date, slot|null, note?)`, `removeAbsence(...)`, `setBusyEvening(db, date, note, by)`, `clearBusyEvening(db, date)`
  - `refreshAlternative(db, ai, mealId): Promise<void>`: called after a `down` vote, a suggestion, or an absence affecting an open week. It recomputes present members, asks `ai.suggestAlternative` with reasons (French strings built from the votes/comments, e.g. "Léo n'aime pas", "Suggestion : lasagnes"), and stores `alternative_dish_id` + `alternative_reason`. If every member is now absent, it sets `dish_id=null`, `empty_reason='Personne à la maison'`. A free-text suggestion first tries a case/accent-insensitive match against the catalogue (that dish becomes the alternative). Otherwise it creates a discovery via `addDishesByName` and uses it if it fits the slot.
  - `acceptAlternative(db, mealId)`: swaps `dish_id` ↔ alternative, sets `changed_at`, clears the alternative
  - `setMealDish(db, mealId, dishId|null)`: boss manual edit, allowed in any status; sets `changed_at`
  - `lockWeek(db, weekId, bossId)`; `autoLock(db, weekId)`: accepts alternatives only where the original has more `down` than `up` votes and the alternative exists, then locks
  - `getWeekView(db, weekId, viewerId): Promise<WeekView>`, where `WeekView = { week; meals: Array<{ meal; dish; alternative; votes: {memberId,value}[]; comments; presentMemberIds; changedSinceViewerVoted: boolean }> ; members }`
  - `getToday(db, now: Date): Promise<{ date: string; meals: Array<{ slot; dish; kind; present: Member[]; absent: { member: Member; note: string|null }[] }>; tomorrow: { slot; dish }|null; votingWeek: { weekId; deadlineAt; viewerHasReacted: boolean }|null }>`
  - Errors: `WeekLockedError` for vote/comment on a locked week.

- [ ] **Step 1: Failing tests** (PGlite, fake Ai):
  - `createDraft builds meals from slots and planner`; `createDraft twice creates one week`.
  - `bossPreview puts draft in preview and releaseWeek opens it`.
  - `down vote produces an alternative`; `acceptAlternative swaps and flags changed`.
  - `suggestion matching an existing dish becomes the alternative`.
  - `absence of everyone empties the meal`; `absence after lock keeps the dish and only adds a suggestion` (`alternative_*` set, status still locked).
  - `rejects vote after lock` → `WeekLockedError`.
  - `autoLock accepts alternative only when downvoted`.
  - `getToday shows absent members with note`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement the service, then thin server actions. Votes, comments and absences call `refreshAlternative` then `revalidatePath`; each boss action uses `requireBoss`. **Step 4:** PASS. Commit `feat(week): lifecycle, reactions, alternatives, lock`.

### Task 9: Web push

**Files:**
- Create: `src/services/push.ts`, `src/app/api/push/subscribe/route.ts`
- Test: `src/services/push.test.ts`

**Interfaces:**
- Produces:
  - `type NotifyCategory = 'menuReady'|'reminder'|'tonight'|'discovery'|'boss'`
  - `type Sender = (sub: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string) => Promise<void>`. It rejects with an error carrying `statusCode` on failure; the default wraps `webpush.sendNotification`.
  - `setNotifyPrefs(db, memberId, prefs: Partial<Record<NotifyCategory, boolean>>)`
  - `saveSubscription(db, memberId, sub: { endpoint; keys: { p256dh; auth } })`
  - `notify(db, memberIds: string[], category: NotifyCategory, payload: { title: string; body: string; url: string }, sender?: Sender): Promise<{ sent: number; removed: number }>`: it skips members whose `notify_prefs[category]` is false, deletes the subscription on 404/410 and continues (Review Focus 5), and logs other errors.
  - `POST /api/push/subscribe` (requires the member cookie).

- [ ] **Step 1: Failing tests** with a fake `Sender`: `sends to all subscriptions of members`; `respects disabled category`; `removes subscription on 410 and continues`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement with `web-push.setVapidDetails` from env. **Step 4:** PASS. Commit `feat(push): subscriptions and notify`.

### Task 10: The tick (all scheduled work)

**Files:**
- Create: `src/services/tick.ts`, `src/app/api/cron/tick/route.ts`
- Test: `src/services/tick.test.ts`

**Interfaces:**
- Consumes: `createDraft`, `autoLock`, `notify`, `getSettings`, time helpers.
- Produces: `runTick(db, deps: { ai: Ai; sender: Sender }, now: Date): Promise<string[] /*actions taken*/>`. The route `GET /api/cron/tick` requires `Authorization: Bearer ${CRON_SECRET}` (401 otherwise) and calls `runTick`.

Each action is guarded by inserting a `notification_log` key (`onConflictDoNothing`). It proceeds only if the insert happened:
1. `draft:<weekStart>`: when `now >= draft time` for the next week and no week exists → `createDraft`. If the week is `open`, notify everyone `menuReady` ("Le menu de la semaine prochaine est prêt 🍽️", "Ton avis avant <jour> <heure>", `/semaine`). If `preview`, notify the bosses (`boss`).
2. `reminder:<weekId>`: when `now >= deadline − 3h` → `reminder` to members with no vote on any meal of that week.
3. `deadline:<weekId>`: when `now >= deadline` and the week is still open → `autoLock` if enabled (then notify everyone "Menu validé ✅"). Otherwise notify the bosses "Les avis sont là, à toi de valider."
4. `tonight:<date>`: when `now >= tonightNotifyTime` on a day with a dinner in a locked week → `tonight` to present members ("Ce soir : <plat>").
5. `discovery:<dishId>`: the day after a discovery was eaten (in a locked week, its date < today, `first_eaten_on` null) → set `first_eaten_on` and notify all with `discovery` ("Alors, ce <plat> ? On le garde ?", `/decouverte/<id>`).
Also: `lockWeek` (Task 8) sends "Menu validé ✅" to everyone. Add that call there via `notify`.

- [ ] **Step 1: Failing tests** (fake clock values passed as `now`, PGlite, fake sender/ai):
  - `creates draft at friday 18:00 Brussels, not at 17:59`.
  - `fires at 18:00 Brussels across DST change` (the week starting `2027-03-29`; the deadline on `2027-03-28` 18:00 CEST = `16:00Z`) (Review Focus 1).
  - `two ticks create one draft` and `reminder sent once` (Review Focus 4).
  - `reminder only to members who have not voted`.
  - `deadline with autoLock off notifies bosses only`.
  - `tonight notification skips absent members`.
  - `discovery question sent once, day after`.
  - Route: `401 without bearer`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. Commit `feat(tick): scheduled drafts, reminders, lock, notifications`.

### Task 11: PWA shell and design system

**Files:**
- Create: `public/manifest.webmanifest`, `public/icons/*` (192, 512, maskable), `src/app/sw.ts`, `src/components/ui/*`, `src/app/layout.tsx` (modify), `tailwind` theme tokens in `src/app/globals.css`
- Test: `src/components/ui/ui.test.tsx` (render smoke with `@testing-library/react`; add `-D @testing-library/react jsdom`)

**Interfaces:**
- Produces: `<GlassCard>`, `<VoteBar deadlineAt: Date; hasReacted: boolean; href: string>` (pulsing dot when `!hasReacted`), `<MemberFaces present: Member[]; absent: {member; note}[]>`, `<DishPhoto url: string|null; name: string>` (fallback = warm gradient + the dish initial in Fraunces, never a broken image), `<ReactionBar mealId; myVote; disabled>` (👍 👎 💬 🔄 🚫, each with a French label), `<Badge kind: 'classique'|'decouverte'|'shabbat'|'chaud'|'rapide'>`. Also `usePushSubscription()`, which asks for permission after the first interaction (not on load) and posts to `/api/push/subscribe`.

Design tokens (from the mockup): cream `#F6EFE4`, terracotta `#B5562F`, ink `#2B211A`, glass `rgba(255,255,255,.16)` + `backdrop-blur-[18px]` + border `rgba(255,255,255,.25)`, radius 26px cards / 22px bars; Fraunces 600/700 for dish names, Inter for the rest. Manifest: `name: "Family Menu"`, `short_name: "Menu"`, `lang: "fr"`, `display: "standalone"`, `theme_color: "#2B211A"`, `background_color: "#F6EFE4"`, `start_url: "/"`.

- [ ] **Step 1: Failing tests:** `DishPhoto renders fallback with initial when url null`; `VoteBar shows pulsing dot only when not reacted`; `ReactionBar disabled when week locked`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. In the service worker, add a `push` handler (show notification with title/body, data.url) and a `notificationclick` handler (focus or open `data.url`). **Step 4:** PASS; `npm run build` green; Lighthouse "installable" check passes on `npm start`. Commit `feat(ui): PWA shell and design system`.

### Task 12: Screens

**Files:**
- Create/modify: `src/app/page.tsx`, `src/app/moi/page.tsx`, `src/app/semaine/page.tsx`, `src/app/semaine/repas/[mealId]/page.tsx`, `src/app/chef/page.tsx`, `src/app/chef/reglages/page.tsx`, `src/app/catalogue/page.tsx`, `src/app/absences/page.tsx`, `src/app/decouverte/[dishId]/page.tsx`, `src/actions/discovery.ts`
- Test: `e2e/smoke.spec.ts`

**Interfaces:**
- Consumes: everything above. Pages are server components calling services. Mutations go through the server actions from Tasks 7–8.

- [ ] **Step 1: Checkpoint with the owner.** Before building the secondary screens (week voting, meal detail, boss view, settings, catalogue, absences, discovery question), show mockups in the same visual language using the brainstorming visual companion. Get the owner's OK and save the agreed mockups to `docs/superpowers/specs/`. The Today screen is already approved (mockup option 1).
- [ ] **Step 2: Failing e2e test** `smoke.spec.ts` (Playwright against `npm run dev` with a PGlite- or Neon-branch-backed `DATABASE_URL`, seeded by a `e2e/seed.ts` that creates 4 members, about 15 dishes and an open week):
  - a kid opens their `/m/<token>` link → Today shows the dish name and the Vote bar;
  - goes to `/semaine`, taps 👎 on one meal → the vote is saved;
  - the boss opens `/chef` → sees the alternative for that meal, taps "Choisir", then "Valider la semaine" → the week is locked;
  - the kid reloads `/semaine` → reactions are disabled and the "Menu validé" state is shown.
- [ ] **Step 3:** FAIL. **Step 4:** Implement the screens:
  - **Today** (`/`): the mockup option 1 layout. Full-bleed photo, glass card with "Ce soir" (or "Ce midi" before 14:00 when a lunch exists), the dish in Fraunces, badges, `MemberFaces`, the "Demain" line, and the `VoteBar` shown while a week is open. Empty state when no meal is planned: "Pas de repas prévu ce soir 🌙".
  - **Semaine** (`/semaine`): a vertical list of days, each meal as a photo card with `ReactionBar`, others' votes as small initials, the comment count, and a "Modifié" badge when `changedSinceViewerVoted`. The deadline countdown sits on top.
  - **Repas** (`/semaine/repas/[id]`): comments thread, a "Proposer autre chose" input (free text + catalogue autocomplete), an "Je ne serai pas là" toggle, and the recipe link.
  - **Chef** (`/chef`, bosses only): per meal, the original vs the alternative side by side with a one-tap "Choisir"; "Changer" opens a catalogue picker; "Libérer le menu" when in preview; "Valider la semaine". A reaction summary per member ("Léo a réagi à 6/10 repas").
  - **Réglages** (`/chef/reglages`): every `Settings` field with French labels, plus "Nouveau lien" per member (shows the link to copy/share).
  - **Catalogue** (`/catalogue`): tabs Classiques / Découvertes; a paste box "Colle une liste de plats (un par ligne)" → `addDishesByName`; the "Proposer des découvertes" button (bosses) → `addAiDiscoveries(3)`; per dish, love/like/dislike buttons, and for bosses archive/promote/edit (including fixing tags and kosher category). Rejected dishes are shown with their reason; adapted ones show the adaptation note.
  - **Absences** (`/absences`): calendar for the next 14 days; tap a day/slot to mark yourself absent with an optional note; "Soirée chargée" toggle per evening.
  - **Découverte** (`/decouverte/[id]`): "On le garde dans nos classiques ?" Oui/Non → `discovery_feedback`. Bosses also see everyone's answers and a "Faire un classique" button.
  - **Moi** (`/moi`, every member): name, the notification toggles per category (`setNotifyPrefs`), and a "Réactiver les notifications" button.
  - Navigation: a bottom tab bar (Aujourd'hui · Semaine · Catalogue · Absences, plus Chef for bosses).
- [ ] **Step 5:** `npx playwright test`: PASS. Commit `feat(ui): screens`.

### Task 13: Deploy and the first real week

**Files:**
- Create: `docs/DEPLOY.md` (in French, short), `vercel.json` (only if needed)

- [ ] **Step 1:** Create the GitHub repo (private) and push. Create the Vercel project from it (Vercel MCP or CLI). Add Neon Postgres from the Vercel Marketplace (free plan). Set all env vars (generate VAPID keys with `npx web-push generate-vapid-keys`; `CRON_SECRET` random 32 bytes). The owner supplies `DEEPSEEK_API_KEY`, and optionally `GEMINI_API_KEY` and `UNSPLASH_ACCESS_KEY`. **Ask the owner before creating any external resource.**
- [ ] **Step 2:** Run migrations against Neon (`npm run db:migrate` with the production `DATABASE_URL`). Deploy. Check that `GET /api/cron/tick` without a bearer returns 401 and with a bearer returns 200 and `[]`.
- [ ] **Step 3:** Scheduler: on Vercel Hobby, cron runs at most daily, so set up a free cron-job.org job (every 15 minutes, GET `${APP_URL}/api/cron/tick` with the `Authorization` header). Also add a daily Vercel cron to the same endpoint as a safety net. Document both in `DEPLOY.md`.
- [ ] **Step 4:** Run `npm run setup:family` against production with the family's real names, and give the owner the 4 links.
- [ ] **Step 5: Family onboarding checklist** (in `DEPLOY.md`, French): each person opens their link in Chrome → "Ajouter à l'écran d'accueil" → accepts notifications. The bosses paste the ~30 classics into the catalogue and fix any wrong tags or kosher categories. Each kid gives opinions on the classics. The owner checks that the next Friday 18:00 draft arrives.
- [ ] **Step 6:** Verify on a real Android phone: the app installs, a push arrives (trigger via a test tick), and Today renders as in the mockup. Commit `docs: deployment and onboarding`.
