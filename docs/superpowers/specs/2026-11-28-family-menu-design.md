# Family Menu: design (fresh restart)

**Date:** 2026-11-28
**Status:** Approved by the owner, 2026-11-28
**Replaces:** the existing `family-planner` codebase (kept archived as reference only)

---

## 1. Intent and the why

A private app for **one family of four** (two parents, kids aged 13 and 15) that settles each week's meals.

Every week the app proposes a menu. Everyone gives their opinion before a deadline. The mother (who cooks) has the last word, with the father holding the same rights as a backup, and then the week is locked: everyone knows what they'll eat, and the discussion is over.

Three objectives. Every decision in this document is judged against them:

1. **Take the mental load off the mother.** She shouldn't have to invent menus or rework them by hand.
2. **End the endless "what do we eat / I don't like this" discussions.** There's one clear process with a deadline and a final decider.
3. **Bring in novelty** that makes eating more enjoyable. New dishes appear regularly, and the ones the family likes become part of the routine.

**What success looks like:** the family runs one full real week through the app. This has never happened with the previous attempt, which never reached a usable state. Getting there quickly matters more than features.

## 2. Goals, non-goals, anti-goals

**Goals (v1)**
- Weekly menu proposal generated automatically (AI, with a no-AI fallback).
- Each member reacts per meal: 👍 / 👎 / comment / "suggest something else" / "I won't be home".
- Absences declared in advance; the plan adapts automatically.
- The app (AI) prepares alternatives itself when a meal gets pushback, so the mother only has to choose.
- The mother locks the week; the app opens on "today's meal" for everyone.
- A dish catalogue made of the family's **classics** and **discoveries**, with a path from discovery to classic.
- Notifications from the app itself (web push).
- A beautiful, effortless phone experience (a hard requirement, see §6).

**Non-goals (v1)**
- Multiple families, sign-up, passwords, admin panel.
- Languages other than French.
- Detailed recipes, steps, ingredient quantities. A **link to a recipe** is enough.
- Full shopping list. *(A light list ("tomatoes, chicken") is a later bonus, §10.)*
- Reading the family calendar automatically (later).
- Home Assistant integration, WhatsApp automation.

**Anti-goals: things that would make it a failure even if it "works"**
- It creates **more** work for the mother than today: manual approvals of every detail, data entry, re-planning by hand.
- Reacting takes the kids more than a tap or two, or requires logging in.
- Endless voting rounds that recreate the discussion inside the app.
- Nagging: too many notifications, so people mute the app.
- It proposes a dish that isn't kosher, or one that doesn't fit Shabbat (§5.6). Even one such proposal breaks trust in it.
- Scope creep back into a "SaaS product" (that's what sank the previous attempt).
- It looks generic or ugly, so the teenagers don't open it.

## 3. Constraints

- **Users:** 4 people, all on **Android** (for now). The kids must be able to use it from anywhere (school), not only on home Wi-Fi.
- **Hosting:** **Vercel** (the owner has used it before). Not the home Raspberry Pi: it is only reachable via Tailscale, which would force the kids to keep a VPN on.
- **Cost:** free or close to it. Vercel free tier, a free Postgres database (Neon via the Vercel Marketplace), AI ≈ a few cents per year.
- **AI provider:** must be swappable. Default **DeepSeek** (the owner already has a key). **Google Gemini free tier** as a free alternative. A **rule-based fallback** so the app works with no AI at all.
- **The family keeps kosher (lightly):** no pork, shellfish or non-kosher fish; meat and dairy never mixed. Friday dinner is a nicer Shabbat dinner; no cooking on Saturday. These are hard rules for every proposal, see §5.6.
- **Language:** French UI only.
- **New repository**, separate from the old `family-planner` repo. The old repo's CLAUDE.md rules (three languages, Docker for everything, Chrome MCP procedures) **do not apply** to the new one; it gets its own short CLAUDE.md.

## 4. Approaches considered

| | Approach | Trade-off | Decision |
|---|---|---|---|
| **A** | **Fresh, small Next.js app on Vercel** (TypeScript end to end, Postgres, PWA) | Fast to reach a usable week, fits Vercel natively; the old code is shelved | **Chosen** |
| B | Cut down the existing React + Express + Prisma app | Reuses work, but multi-family/auth/admin/i18n run through everything, so removing them costs as much as rewriting, and Express doesn't fit Vercel | Rejected |
| C | Mealie as the recipe backend + a small custom app for the loop | Mealie centres on detailed recipes (not needed), adds a second service to host and connect | Rejected |
| — | Host on the Raspberry Pi next to Home Assistant | Tailscale-only access is friction for the kids | Rejected |
| — | Rust for the backend | The UI must be web/TypeScript anyway; two languages; the backend is small; Rust is a less travelled path on Vercel | Rejected |
| — | Native APK instead of a PWA | Same reach (all Android), but a rebuild and reinstall on 4 phones for every change. The PWA can be wrapped into an APK later (Capacitor) without a rewrite | PWA now, APK optional later |

## 5. How it works (decided with the owner)

### 5.1 People and identity
- **Four members**, fixed. Each has a **personal secret link**. Opening it once identifies the person on that phone (long-lived cookie) and offers "Add to home screen". No passwords.
- **Two members have the "boss" role: the mother and the father.** The mother is the main decider. The father has exactly the same rights, as a backup when she doesn't want to deal with it or isn't around. Either one can choose alternatives, edit and lock. Boss notifications go to both. The kids can propose and give opinions but don't decide.
- The boss can regenerate someone's link (lost phone).

### 5.2 The catalogue
Each dish has a name, short description, photo, optional recipe link, rough prep time, a few tags (quick, vegetarian, light, comfort, season…), and a status:
- **Classic:** something the family already eats regularly.
- **Discovery:** something new, proposed by the AI or added from a link.
- (Archived: no longer proposed.)

Each dish also carries its kosher category (meat / dairy / parve) and tags such as *festive* and *keeps warm* (§5.6).

Every member can keep a standing opinion per dish (love / like / dislike). These feed the proposals.

**Getting the catalogue started:** the boss (or the father with her) types or pastes a plain list of the family's usual dishes, around 30 names. The AI fills in prep time, tags and description; a photo is found automatically. Entering data is a one-off chore and must be quick.

**Adding discoveries:**
- **AI-suggested:** the AI proposes dishes related to what the family likes ("you love tacos, try Korean beef bowls").
- **From a link:** paste a URL from HelloFresh, Jow, Marmiton, a blog, etc.; the app reads the page's recipe data (name, photo, time). The old repo's HelloFresh importer can serve as a reference.

**Discovery → classic:** after a discovery has been eaten, each member is asked one question the next day: "Should this become one of our classics?" If the boss agrees (or the family is broadly positive, with the boss able to overrule), it becomes a classic.

### 5.3 The weekly cycle
1. **Draft (day and time configurable, default Friday 18:00):** the app generates next week's menu: mostly classics, plus a set number of discoveries (default 1–2). It takes into account standing opinions, what was eaten in recent weeks (variety), declared absences, and evenings marked as busy.
   - *Option (boss setting):* the boss reviews the draft privately first and releases it when ready. Default: it goes straight to everyone.
2. **Open for reactions (until the deadline: day and time configurable, default Sunday 18:00):** every member, the boss included, can on each meal: 👍, 👎, comment, "suggest something else" (free text or pick from the catalogue), "I won't be home". Absences can also be declared for any day ahead of time.
3. **The app prepares alternatives itself:** when a meal gets a 👎, a "suggest something else", a comment asking for a change, or an absence that changes the situation, the app generates **one alternative** for that meal and shows it next to the original. The boss switches with **one tap**. Meals that change are flagged so the others can give them a quick look before the deadline. **There is no second full round.**
4. **Lock:** the boss locks the week. *Option (boss setting):* if she does nothing by the deadline, it auto-locks, keeping originals unless an alternative is clearly better-received. After the lock there's no more voting, but absences can still be declared, and the app suggests an adjustment to the boss if a meal no longer makes sense.
5. **During the week:** the app opens on today's meal (§6). After a discovery is eaten → the "make it a classic?" question.

### 5.4 Absences and busy days (handled by the app, not the mother)
- **Nobody home** for a meal → no meal planned for that slot.
- **Some members absent** → the app adapts the choice. If both kids are out, it can pick something the parents love that the kids don't.
- **Busy evening** (activities) → a quick meal. Discoveries are never placed on busy evenings.
- Busy evenings are marked when the draft is made, or any time before the deadline, by any member.

### 5.5 Notifications (web push from the app itself)
- "Next week's menu is ready": everyone.
- Reminder a few hours before the deadline, **only to members who haven't reacted yet**.
- To the boss: alternatives are ready / everyone has reacted / deadline reached.
- "Week locked": everyone.
- Optional per member: "Tonight: …" in the late afternoon.
- The "make it a classic?" question the day after a discovery.
- Nothing else. Each member can turn categories off.

**Which meals get planned, the draft time, the deadline, the number of discoveries and the auto-lock option are all settings** that either boss can change in the app. The values in this document are only defaults.

### 5.6 Kosher and Shabbat (hard rules)
These apply to **everything**: generated proposals, AI alternatives, AI-suggested discoveries, dishes added by name, and dishes imported from a link.

- **Every dish is classified** as **meat**, **dairy** or **parve** (neither), and the AI checks this when the dish is enriched. A dish that mixes meat and dairy is not allowed. Poultry counts as meat.
- **Forbidden ingredients:** pork and pork products, shellfish and crustaceans (shrimp, mussels, crab, lobster…), non-kosher fish (only fish with fins and scales: e.g. salmon, cod, tuna, sea bream are fine; eel, catfish, monkfish, shark, sturgeon are not), and other non-kosher animals (rabbit…). The list is editable in settings.
- **Imported or AI-suggested recipes that break a rule are adapted, not just rejected,** because most HelloFresh-style recipes need small changes: cream → plant-based cream in a meat dish, bacon → smoked turkey/beef, shrimp → a kosher fish. The adapted version is what's stored, with a note of what changed. If a dish can't reasonably be adapted, it's rejected with a short reason.
- **Friday dinner = Shabbat dinner:** a slightly nicer, festive meal. The AI picks from dishes tagged *festive*, whether meat, fish or dairy. *(Updated 2026-11-28: the family often eats salmon on Friday nights, so there is no meat requirement.)*
- **Saturday: no cooking.** Saturday lunch must be a dish that **keeps hot on a warming plate** for hours without spoiling: stews, cholent/tfina, braised meats, roast chicken, rice dishes, kugels… Dishes carry a *keeps warm* tag, which the AI sets during enrichment.
- **Friday is a heavy cooking day** (Shabbat dinner and Saturday lunch are both made Friday), so the AI keeps the pair manageable, e.g. one elaborate and one simple, or both sharing a base.
- Meat comes from a kosher butcher; everything else from a normal supermarket. This only matters for the later shopping list (meat listed separately).

A "Share in WhatsApp" button (opening WhatsApp with a pre-filled message and link) is an optional small extra, not required.

## 6. Look and experience (hard requirement)

The teenagers won't open it twice if it's not beautiful and effortless. Chosen with the family's 15-year-old:

- **Style:** full-screen food photo, frosted-glass cards, warm serif titles for dish names (Fraunces-like) with a clean sans-serif for the rest (Inter-like), and a warm cream / terracotta accent palette.
- **Home screen = today:** today's dish large over its photo; prep time; classic or discovery badge; who's eating tonight (initials, absent ones crossed out with a reason); and **a big "Vote" bar at the bottom, within thumb reach**, with a pulsing dot while voting is open.
- Reference mockup: [`2026-11-28-family-menu-today-mockup.html`](2026-11-28-family-menu-today-mockup.html), option **1 · "Vote button at the bottom"**. (Option 2 was rejected.)
- Reacting to a meal is **one tap**. Commenting or suggesting is at most two.
- Every dish needs a good photo. Dishes without one need a designed fallback that still looks intentional, not a broken-image icon.

Other screens (reactions flow, boss view, catalogue, settings) should follow the same visual language. Their exact layout is left to the builder, but they should be shown to the owner as mockups before being finalised.

## 7. Technical shape (decided)

- **Next.js (App Router), TypeScript end to end**, deployed on **Vercel**.
- **Postgres** (Neon, free tier via the Vercel Marketplace).
- **PWA:** web app manifest, service worker, installable on Android home screen, web push (VAPID).
- **AI behind an interface**, with three implementations: DeepSeek (default), Gemini (free), rule-based fallback. Selected by configuration. The AI returns structured output that is validated before it is used. The fallback kicks in automatically if the AI call fails.
- **Scheduled jobs** for: Friday draft, deadline reminders, deadline lock or boss notification, "tonight" notifications, next-day discovery question.

## 8. Data (indicative)

Roughly: `Member`, `Dish`, `DishOpinion`, `Week`, `Meal` (with its current dish and an optional pending alternative), `Reaction` (type + optional comment / suggestion), `Absence`, `PushSubscription`, `Settings` (one row). Around 9 tables, versus 24 in the old app.

## 9. Left to the builder

- ORM / query layer, UI component library, PWA tooling, test tooling.
- Photo source for dishes (e.g. a free image API searched by dish name) and the fallback design.
- How to fit scheduled jobs within Vercel's free-tier limits (check current cron/scheduling limits; use an external free scheduler if needed).
- The exact prompt and scoring the AI and the fallback use, within the rules of §5.
- Layout of secondary screens (shown to the owner as mockups first).
- How link import extracts recipe data (structured recipe data on the page first).

## 10. Builder's calls made in this document (please check)

These weren't explicitly discussed; they're proposals the owner can correct:

1. **Which meals get planned:** a boss setting per weekday (lunch and/or dinner). Default: **dinner every day + lunch on Saturday (keeps-warm), Sunday and Wednesday** (Belgian school half-day).
2. **Default timings (all configurable in settings):** draft Friday 18:00, deadline Sunday 18:00, week = Monday→Sunday.
3. **Discoveries per week:** default 2, adjustable 0–3, never on busy evenings.
4. **Variety rule:** a classic doesn't come back within 2 weeks, unless the boss puts it in by hand.
5. **AI-suggested discoveries get a recipe *search* link** (e.g. Marmiton search for the dish name), never an AI-invented URL, because AI models make up links that don't exist.
6. **The boss can always edit by hand:** swap any meal for any catalogue dish, even after locking. The AI alternatives are a shortcut, not the only path.
7. **Discovery → classic rule:** the boss decides. Other members' answers are shown to her as advice.
8. **Everyone can add dishes** (by name or link) as discoveries. Only the boss can archive dishes or promote them to classics.
9. **Reactions and comments are visible to the whole family**, not only to the boss. Seeing that your brother also voted 👎 makes the result feel fair. *(If this turns out to restart arguments, it can become boss-only.)*
10. **A free-text "suggest something else"** ("des lasagnes !") is matched to an existing dish if there is one; otherwise it becomes a new discovery, enriched by the AI like any other.
11. **Saturday dinner** (Shabbat ends early in winter and late in summer): planned as a **simple meal**, either cold, prepared Friday, or very quick after Shabbat. This can be set to "not planned".
12. **Fish with meat:** not mixed in the same dish is **not enforced** by default, since you described your practice as light. It's a setting.
13. **Notifications are sent normally on Shabbat** (confirmed by the owner: the family uses phones on Shabbat). No quiet-hours setting needed.
14. **Guests are out of scope** for v1. Portions aren't tracked, since there are no quantities.
15. **Milestones:**
   - **M1, "first real week":** links/identity, catalogue (paste list + AI enrichment + photos), draft generation, reactions/absences/comments, AI alternatives, boss view and lock, today screen, push notifications, discovery → classic question.
   - **M2, polish and fun:** link import, a swipe-style "rate the catalogue" screen for the kids, auto-lock, WhatsApp share, more AI suggestion quality.
   - **M3, bonuses:** light shopping list, calendar integration, APK wrap.
