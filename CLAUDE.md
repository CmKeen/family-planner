@AGENTS.md

# Family Menu

A private PWA that settles one family's weekly meals: the AI drafts a menu → everyone reacts before a deadline → a "boss" (mum, or dad as backup) locks it → the app opens on today's meal.

Three objectives that every change is judged against:
1. Take the mental load off the mother (no manual re-planning).
2. End the "what do we eat / I don't like this" discussions.
3. Bring in novelty: discoveries that can become classics.

Design: `docs/superpowers/specs/2026-11-28-family-menu-design.md`. Plan: `docs/superpowers/plans/`.

## Hard rules
- **French-only UI**, with strings written directly (no i18n library).
- **Kosher is non-negotiable:** no forbidden ingredients, no meat+dairy (poultry = meat). Friday dinner = Shabbat (festive: meat or fish, often salmon); Saturday lunch keeps warm; Saturday dinner simple. Every dish goes through `src/domain/kosher.ts`.
- Times are configured in `Europe/Brussels` and stored as UTC.
- Pure logic lives in `src/domain/` (no I/O, fully unit-tested). Services in `src/services/` take `db` as their first argument.
- Never trust AI output: Zod-parse it, validate it, and fall back to the rule-based planner.
- No `console.log`: use `log` from `src/lib/log.ts`.
- Private family app: no multi-tenancy, accounts, admin panel or i18n.
- Test first (Vitest). Service tests use `createTestDb()` (PGlite).

## Commands
- `npm test` · `npm run typecheck` · `npm run build` · `npm run dev`
- `npm run db:generate` (after schema changes) · `npm run db:migrate`
- `npm run setup:family -- "Maman:boss" "Papa:boss" "Léo:member" "Emma:member"`
