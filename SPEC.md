# UniTracker v2 Specification (Phased Rollout)

Implement the following features incrementally on top of the existing UniTracker codebase. Complete, test, and commit each phase before starting the next.

---

## Phase 1 (TOP PRIORITY): Telegram Deadline Notifications

### 1. Database Schema (Prisma)
Add the following to `schema.prisma`:
- **`NotificationSettings`** (1-to-1 with `User`):
  - `id`, `userId` (unique), `telegramEnabled` (Boolean, default `false`), `telegramBotToken` (String?, encrypted or stored safely), `telegramChatId` (String?), `reminderDays` (Int[], default `[14, 7, 3, 1]`), `notifyOnStatusChange` (Boolean, default `false`), `timezone` (String, default `"UTC"`), `updatedAt`.
- **`NotificationLog`** (prevents duplicate alerts on container restarts):
  - `id`, `userId`, `entityType` (enum: `APPLICATION`, `SCHOLARSHIP`), `entityId` (UUID), `daysBefore` (Int), `sentAt` (DateTime).
  - Add a unique constraint on `[userId, entityType, entityId, daysBefore]`.

### 2. Backend Implementation
- **Telegram Service (`backend/src/services/telegram.ts`):**
  - Sends formatted HTML/Markdown messages via native `fetch` to `https://api.telegram.org/bot<TOKEN>/sendMessage`.
  - Handles API errors gracefully (invalid token, blocked bot, network timeout) without crashing the server.
- **Cron Scheduler (`node-cron`):**
  - Runs hourly (or daily at a configurable hour) inside the Fastify backend.
  - Checks all users with `telegramEnabled = true`.
  - Finds active applications (excluding `REJECTED`, `OFFER`, and archived universities) whose program `deadline` is in `N` days (matching `reminderDays`).
  - Checks `NotificationLog` to ensure the same reminder wasn't already sent; if not, sends a clean Telegram message (University, Program, Days left, Deadline date, Status) and logs it.
- **API Endpoints:**
  - `GET /api/settings/notifications` — returns current settings (mask `telegramBotToken` on GET, e.g., `123456:ABC...***`).
  - `PUT /api/settings/notifications` — updates settings (keep existing token if masked/empty).
  - `POST /api/settings/notifications/test` — sends a test message immediately and returns success/error details from Telegram API.

### 3. Frontend Implementation
- Add a **Settings** link in the top navigation bar (`/settings`).
- Build a **Telegram Notifications** card:
  - Toggle to enable/disable notifications.
  - Inputs for **Bot Token** and **Chat ID** (with a brief 3-step helper hint: `@BotFather` -> `/newbot`, `@userinfobot` -> Chat ID).
  - Multi-select / checkboxes for reminder intervals (`30d`, `14d`, `7d`, `3d`, `1d`).
  - **"Send Test Message"** button with loading state and clear success/error toast.

---

## Phase 2: Auto-Log Status History, Tags & Global Search (`Cmd/Ctrl + K`)

1. **Automatic Status Activity Log:**
   - Add `isSystem` (Boolean, default `false`) to `Comment`.
   - Whenever `Application.status` is updated, automatically insert a system comment (e.g., `Status changed from Preparing to Applied`) rendered with a subtle muted style in the Activity feed.
   - If `notifyOnStatusChange` is enabled in Telegram settings, also push a brief Telegram notification.
2. **Tags (Labels):**
   - Add `Tag` (`id`, `userId`, `name`, `color`) with a many-to-many relation to `Application`.
   - Allow creating/attaching tags on the Application detail page and filtering by tags on the Dashboard.
3. **Global Search (`Cmd/Ctrl + K`):**
   - Add `GET /api/search?q=...` searching across Universities (name, city, notes), Programs, Applications, Comments, and Document original filenames.
   - Add a Command Palette modal triggered by `Cmd/Ctrl + K` (and a search icon in the navbar) with keyboard navigation.

---

## Phase 3: Test Scores / GPA Profile & Eligibility Check

1. **Academic Profile & Test Scores:**
   - Add `AcademicProfile` (`userId`, `gpa`, `gpaScale`, `notes`) and `TestScore` (`id`, `userId`, `testType` e.g. `IELTS`, `TOEFL`, `GRE`, `GMAT`, `score`, `subscores` JSON?, `testDate`, `expiryDate`, `institutionCodeNotes`).
   - Add a **Profile / Scores** section under `/settings` (or `/profile`).
2. **Program Requirements & Eligibility Badges:**
   - Add optional `minGpa` (Float?) and `minLanguageTest` (String?) / `minLanguageScore` (Float?) to `Program`.
   - On Program cards and Application detail pages, automatically compare against the user's profile and show a subtle visual badge (`Meets requirements` / `Below threshold`).

---

## Phase 4: Scholarships Tracker, Email Snippets & Relocation Checklist

1. **Scholarships Tracker:**
   - Add `Scholarship` (`id`, `userId`, `applicationId?`, `name`, `provider`, `amount`, `deadline`, `status`, `url`, `notes`).
   - Add a **Scholarships** tab in the navbar and include Scholarship deadlines in the Phase 1 Telegram cron job.
2. **Email Templates (Snippets):**
   - Add `EmailSnippet` (`id`, `userId`, `title`, `subject`, `body`).
   - Support quick variable substitution (`{{university}}`, `{{program}}`, `{{coordinator}}`) when opened from an Application page, with a one-click **Copy to Clipboard** button.
3. **Relocation & Visa Checklist:**
   - Add `relocationChecklist` (JSON array of `{ id, title, completed }`) to `Application`.
   - Automatically display this checklist card on the Application detail page when `status === 'OFFER'` (pre-populated with sensible defaults like Apostille, Visa appointment, Health insurance, Housing).