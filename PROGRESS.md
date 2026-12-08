# UniTracker v2 — Progress

Tracks the rollout of [SPEC.md](SPEC.md). Each phase is completed, tested and committed on its own branch before the next one starts.

Legend: `[x]` done · `[ ]` to do

## Baseline

- [x] v1 committed and pushed to `main` (`2916f8f`)
- [x] Phase 1 merged into `main` (`e54e725`)

## Phase 1: Telegram deadline notifications (branch `phase-1-telegram`)

### Decisions

- **Bot token storage:** encrypted with AES-256-GCM. The key comes from the optional `ENCRYPTION_KEY` setting; if it is not set, a key is derived from `JWT_SECRET` with HKDF. Changing `JWT_SECRET` while relying on the fallback means users must re-enter their bot token.
- **Scheduling:** `node-cron` runs every hour. A user's reminders are sent once their local time (in their chosen timezone) reaches `NOTIFY_HOUR`, which defaults to 9.
- **Catch-up:** the reminder sent is the one for the smallest configured interval `N` with `daysLeft <= N` that has not been sent yet. Downtime therefore delays a reminder instead of losing it, and a deadline added late produces one message, not a burst.
- **Days left:** counted in calendar days in the user's timezone. Deadlines are stored as UTC calendar dates.
- **No duplicates:** the `NotificationLog` row is inserted before sending, and the unique constraint blocks duplicates from restarts or a second backend instance. If the send fails, the row is deleted so the next run retries.
- **Changed deadlines:** changing a program's deadline clears the reminder logs of its applications.
- **Eligible applications:** status is not `OFFER` or `REJECTED`, the university is not archived, and the deadline is today or later.

### Tasks

- [x] Prisma: `NotificationSettings`, `NotificationLog`, `NotificationEntityType` enum, plus a migration
- [x] `services/crypto.ts`: encrypt/decrypt with AES-256-GCM, mask the token
- [x] `services/telegram.ts`: `sendMessage` via fetch, with a timeout and typed errors
- [x] `services/reminders.ts`: `runReminderCheck(now)`, which can be tested without the cron job
- [x] `plugins/scheduler.ts`: hourly `node-cron` job, switched off by `NOTIFICATIONS_CRON_ENABLED=false`
- [x] Routes: `GET/PUT /api/settings/notifications`, `POST /api/settings/notifications/test`
- [x] Clear reminder logs when a program's deadline changes
- [x] Config: `ENCRYPTION_KEY`, `NOTIFY_HOUR`, `NOTIFICATIONS_CRON_ENABLED`, `TELEGRAM_API_URL` in env, `.env.example` and compose
- [x] Frontend: Settings nav link, `/settings` page, Telegram card (toggle, token/chat ID with helper hint, interval checkboxes, timezone, test button)
- [x] Tests: settings API (masking, keeping the saved token, isolation), test endpoint, reminder logic (days, timezone, catch-up, dedupe, failure retry, exclusions)
- [x] README: notifications section
- [x] Lint, typecheck and build pass; commit and push
- [x] Easier connection (added after feedback): paste the token, click Connect, then press Start or send the bot any message. The chat is detected through `getUpdates`, using a one-time deep-link code, with any message sent after Connect as a fallback. Manual chat ID entry is kept as a fallback.

Verified: 60 backend tests pass, of which 40 are new. On the running Docker stack the migration applied over existing data, the scheduler started, and the real Telegram API's error for an invalid token reaches the UI as a clear message. The user confirmed that a real test message was delivered to Telegram.


## Phase 2: Status history, tags, global search (branch `phase-2-history-tags-search`)

### Decisions

- **Status history:** every status change, whether from the status menu, the funnel or a drag on the board, writes a system comment such as "Status changed from Preparing to Applied". It is written in the same transaction as the update. System comments cannot be edited but can be deleted.
- **Telegram on status change:** sent when `notifyOnStatusChange` is on. It is sent without making the API wait, and failures are only logged. The toggle appears in Settings now.
- **Tags:** each user has their own tags, with names unique per user and colours from a fixed palette. Tags and applications are many-to-many. They are set on an application through `PATCH /applications/:id { tagIds }`. The dashboard filter matches applications with *any* of the selected tags.
- **Search:** `GET /api/search?q=` needs at least 2 characters. It does a case-insensitive substring match across universities (name, city, country, notes), programs, applications, comments and document file names. It returns up to 5 results per group, each with a short snippet, and every query is scoped to the user.
- **Command palette:** opened with ⌘K / Ctrl+K or the search button in the navbar. Results are debounced, navigated with ↑/↓, opened with Enter and closed with Esc. Comment results open the application with that comment highlighted.
- **Housekeeping:** deleting an application also deletes its reminder log rows (left over from Phase 1).

### Tasks

- [x] Prisma: `Comment.isSystem`, `Tag` + many-to-many with `Application`, migration
- [x] Automatic status-change system comment + optional Telegram message; system comments read-only
- [x] Settings toggle for status-change notifications
- [x] Tags API (`GET/POST/PATCH/DELETE /api/tags`), `tagIds` on application PATCH, `tags` filter on the list
- [x] Tag picker on the application page, tag chips + tag filter on the dashboard
- [x] `GET /api/search` + ⌘K command palette
- [x] Clear reminder logs when an application is deleted
- [x] Tests: status history (+ Telegram), tags (CRUD, isolation, filter, foreign tag rejected), search (all groups, isolation)
- [x] README, lint/typecheck/build, commit and push

## Phase 3: Academic profile and eligibility (branch `phase-3-eligibility`)

### Decisions

- **Profile:** one `AcademicProfile` per user, holding `gpa` (optional), `gpaScale` (default 4.0) and `notes`. It is created on first save (upsert). `GET /api/profile` returns the profile, using defaults if none has been saved yet, together with the user's test scores.
- **Test scores:** `testType` is free text with suggestions (IELTS, TOEFL, GRE, GMAT, Duolingo, TestDaF, …), so less common tests also work. Test types are matched case-insensitively. `subscores` is an optional `{ name: number }` object; the UI offers preset sections per test (for example L/R/W/S for IELTS/TOEFL). It also stores `testDate`, `expiryDate` and `institutionCodeNotes`.
- **Program requirements:** optional `minGpa`, `minLanguageTest` and `minLanguageScore`. `minGpa` is read on the user's GPA scale. If it is larger than the user's scale (e.g. 85 against 4.0), the scales differ and the check is reported as "can't compare" rather than failed.
- **Eligibility is computed on the server** by one pure function, `evaluateEligibility`, and attached as `eligibility` to programs in `GET /universities/:id`, `GET /universities/:id/programs` and `GET /programs/:id`, and to `GET /applications/:id`. Result: `status` is `NONE` (no requirements), `MEETS`, `BELOW` (any check failed) or `INCOMPLETE` (nothing failed, but data is missing), plus a list of per-check results with a short explanation.
- **Language check:** uses the user's best score of the matching test that is still valid on the program deadline (today if there is no deadline). An expired score counts as failed, with the reason given. A minimum score without a test type is ignored.
- **Badges:** "Meets requirements" (green), "Below threshold" (amber) and "Missing scores" (gray), with the per-check details on hover/click. They appear on program cards (university page) and in the application header. There is no badge when a program has no requirements.

### Tasks

- [x] Prisma: `AcademicProfile`, `TestScore`, `Program.minGpa/minLanguageTest/minLanguageScore`, migration
- [x] `services/eligibility.ts` + attach to program and application responses
- [x] Profile API: `GET/PUT /api/profile`, `POST /api/profile/test-scores`, `PATCH/DELETE /api/profile/test-scores/:id`
- [x] Frontend: profile and test-score cards in Settings; requirement fields in the program form; eligibility badge on program cards and the application page
- [x] Tests: eligibility unit tests (scales, expiry, best score, statuses), profile API (upsert, scores CRUD, isolation), eligibility in responses
- [x] README, lint/typecheck/build, commit and push

## Phase 4: Scholarships, email snippets, relocation checklist (branch `phase-4-scholarships-snippets-relocation`)

### Decisions

- **Scholarships:** `Scholarship` stores `name`, `provider`, `amount` (free text, e.g. "€1,200/month", since amounts mix currencies and periods), `deadline`, `status`, `url` and `notes`, plus an optional `applicationId`. The application must belong to the user, and the link is cleared if that application is deleted. Statuses: Researching → Preparing → Applied → Awarded / Rejected.
- **Scholarships page:** `/scholarships` (navbar tab) has a list sorted by nearest deadline, a status filter, and a create/edit dialog with an optional linked application. Linked scholarships are also listed on the application page.
- **Reminders:** the hourly job also covers scholarship deadlines. It uses the same intervals, timezone, catch-up and no-duplicate rules (`NotificationLog` with `entityType = SCHOLARSHIP`), and skips Awarded/Rejected. Application and scholarship reminders are sent together, earliest deadline first. Changing a scholarship's deadline, or deleting it, clears its reminder log.
- **Email snippets:** `EmailSnippet` stores `title`, `subject` and `body`, managed in Settings. On an application page an **Email templates** dialog fills in `{{university}}`, `{{program}}` and `{{coordinator}}`, plus `{{degree}}`, `{{deadline}}`, `{{applicationNumber}}` and `{{name}}`. Placeholders with no value stay visible and are flagged. Each part has a copy button, with a fallback copy method for plain-HTTP self-hosting. If you have no templates, a button adds a few example ones.
- **Relocation checklist:** `Application.relocationChecklist` is a nullable JSON list of `{ id, title, completed }`. The first time an application reaches `OFFER`, the defaults are saved: Accept the offer, Apostille / legalize documents, Visa appointment, Proof of funds, Health insurance, Housing, Travel, Register address after arrival. An existing Offer application without a checklist gets the defaults on read. The card is shown only while the status is Offer, and the list is kept if the status changes. You can tick, add and remove items.

### Tasks

- [x] Prisma: `Scholarship` (+ status enum), `EmailSnippet`, `Application.relocationChecklist`, migration
- [x] Scholarships API (`GET/POST /api/scholarships`, `GET/PATCH/DELETE /api/scholarships/:id`, filters `status`, `applicationId`) + reminder log cleanup
- [x] Reminder job: scholarship deadlines
- [x] Snippets API (`GET/POST /api/snippets`, `PATCH/DELETE /api/snippets/:id`)
- [x] Relocation checklist: defaults on OFFER, `relocationChecklist` on application PATCH
- [x] Frontend: Scholarships page + nav tab, linked scholarships on the application page; snippets card in Settings + template dialog with copy; relocation checklist card
- [x] Tests: scholarships (CRUD, isolation, foreign application rejected, link cleared on delete), scholarship reminders, snippets CRUD/isolation, relocation defaults
- [x] README, lint/typecheck/build, commit and push
