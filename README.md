# UniTracker

A self-hosted web app for tracking university applications: universities, programs, deadlines, document checklists, application status, notes, and every file you send or receive. All of it stays on your own server.

The whole stack, including PostgreSQL, runs in Docker with one command.

---

## Features

- **Universities**: create, edit, archive/unarchive and delete. Each one stores a location, website and portal links, a priority, and **Markdown notes** with a live preview.
- **Programs**: add several programs per university, each with a degree, language, application window, deadline, tuition and scholarship details, requirement notes, and a **checklist of required documents**.
- **Applications**: one application per program, moved through the funnel
  `Interested → Preparing → Applied → Interview → Offer / Waitlisted / Rejected`. You can also record the application number, submission date, coordinator contact and result notes.
- **Dashboard**: a **table or Kanban board** (drag cards to change their status) of all applications. You can filter by status, country and free-text search. It is sorted by the **nearest upcoming deadline** by default and shows checklist progress at a glance.
- **Activity feed**: a chronological, Markdown-formatted log per application, where you can **attach one or more files** (PDF, DOCX, PNG, JPG, TXT) to a comment.
- **Unified Documents tab**: every file of an application in one place. That covers files uploaded directly and files attached to comments, with their category and the comment and date they came from.
- **File handling**: download files under their original name, preview PDFs and images in the browser, re-categorize files, and delete them. Deleting a document, comment, application, program or university also removes the files from disk.
- **Telegram deadline reminders**: connect your own Telegram bot in Settings and get a message 30, 14, 7, 3 or 1 days before each application and scholarship deadline, counted in your timezone. Reminders are never sent twice. If the server was down on a reminder day, the reminder is sent late instead of being skipped.
- **Status history**: every status change is logged in the activity feed automatically, and can optionally be sent to Telegram.
- **Tags**: colored labels (e.g. "Dream", "Safety") on applications, with a tag filter on the dashboard.
- **Global search**: press **⌘K / Ctrl+K** to search universities, programs, applications, comments and file names, with keyboard navigation.
- **Academic profile & eligibility**: store your GPA and test scores (IELTS, TOEFL, GRE, GMAT, …, with section scores and expiry dates) in Settings. Programs can set a minimum GPA and language score. Each program card and application then shows a **Meets requirements / Below threshold / Missing scores** badge. A score only counts if it is still valid on the program's deadline.
- **Scholarships**: a separate tracker for grants and stipends, with provider, amount, deadline, status, link and notes. A scholarship can be linked to an application, and scholarship deadlines are included in the Telegram reminders.
- **Email templates**: reusable emails with `{{university}}`, `{{program}}`, `{{coordinator}}` and other placeholders. They are filled in from the application page, with one-click copy and an "Open in email app" link.
- **Relocation & visa checklist**: when an application reaches **Offer**, a checklist appears on its page with Apostille, visa appointment, proof of funds, health insurance, housing and more. You can tick, add and remove steps.
- **Multi-user**: each account's data is strictly isolated. Registration can be closed once your accounts exist.
- **API docs**: an OpenAPI/Swagger UI at `/api/docs`.

## Architecture

```
                 ┌──────────────────────────── docker network "internal" ─────────────────────────┐
 browser ──:8080─┤ frontend (Nginx)                backend (Fastify, Node 24)      db (PostgreSQL 16) │
                 │  • serves the React SPA  ──/api──►  • REST API + Swagger  ──────►  • volume pg_data  │
                 │  • reverse proxy, 50 MB bodies      • JWT auth (httpOnly cookie)                      │
                 │                                     • Prisma ORM, Zod validation                      │
                 │                                     • files → volume uploads_data                     │
                 └──────────────────────────────────────────────────────────────────────────────────────┘
```

| Layer    | Stack                                                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------- |
| Frontend | React 19, Vite, TypeScript (strict), Tailwind CSS v4, TanStack Query, React Router, react-markdown       |
| Backend  | Node.js 24 LTS, Fastify 5, Prisma 6, PostgreSQL 16, Zod 4, `@fastify/jwt`, `@fastify/multipart`, bcrypt  |
| Infra    | Multi-stage Dockerfiles, non-root containers, Nginx reverse proxy, named volumes                        |

Only the frontend container publishes a port. The database and API are reachable only on the internal Docker network.

## Quick start (Docker)

Requirements: Docker with the Compose plugin.

```bash
git clone https://github.com/i-arefiev/uni-tracker.git
cd uni-tracker
cp .env.example .env
# Edit .env: set POSTGRES_PASSWORD and JWT_SECRET (openssl rand -base64 48)
docker compose up -d --build
```

Open **http://localhost:8080**, create an account, and start adding universities.

Database migrations run automatically every time the backend starts (`prisma migrate deploy`).

### Updating

```bash
git pull
docker compose up -d --build
```

### Backups

All state lives in two named volumes:

| Volume         | Contents               |
| -------------- | ---------------------- |
| `pg_data`      | PostgreSQL data        |
| `uploads_data` | Uploaded files on disk |

To back up the database:

```bash
docker compose exec db pg_dump -U unitracker unitracker > unitracker-$(date +%F).sql
```

To back up the uploaded files:

```bash
docker run --rm -v unitracker_uploads_data:/data -v "$PWD":/backup alpine \
  tar czf /backup/uploads-$(date +%F).tgz -C /data .
```

### Telegram reminders

1. In Telegram, open **@BotFather**, send `/newbot`, and copy the bot token.
2. In UniTracker, go to **Settings → Telegram notifications**, paste the token and click **Connect**.
3. Click **Open @yourbot in Telegram** and press **Start**, or just send the bot any message. The page detects your chat within a couple of seconds, saves it and sends a "✅ Connected" message. You never need to look up a chat ID. Entering one by hand is still possible, for example for group chats.

Then pick the reminder days and your timezone and save.

An hourly job checks deadlines and sends at most one message per reminder interval. If you move a program's deadline, its reminders start over. Tokens are stored encrypted (AES-256-GCM) and the API only ever returns them masked. Set `ENCRYPTION_KEY` so you can rotate `JWT_SECRET` without making users re-enter their tokens.

### Running behind HTTPS

Put your TLS-terminating proxy (Caddy, Traefik, nginx, …) in front of the published port, and set `COOKIE_SECURE=true` in `.env` so the session cookie is only sent over HTTPS.

## Configuration

All settings live in `.env` (see [.env.example](.env.example)).

| Variable             | Default      | Description                                                          |
| -------------------- | ------------ | -------------------------------------------------------------------- |
| `APP_PORT`           | `8080`       | Host port the web UI is published on                                 |
| `POSTGRES_USER`      | `unitracker` | Database user                                                        |
| `POSTGRES_PASSWORD`  | _(required)_ | Database password (use URL-safe characters)                          |
| `POSTGRES_DB`        | `unitracker` | Database name                                                        |
| `JWT_SECRET`         | _(required)_ | Secret for signing session tokens, at least 32 characters            |
| `JWT_EXPIRES_IN`     | `7d`         | Session lifetime (`30m`, `12h`, `7d`, …)                             |
| `MAX_FILE_SIZE_MB`   | `25`         | Maximum size of a single uploaded file                               |
| `COOKIE_SECURE`      | `false`      | Set to `true` when served over HTTPS                                 |
| `ALLOW_REGISTRATION` | `true`       | Set to `false` to close sign-ups                                     |
| `LOG_LEVEL`          | `info`       | Backend log level                                                    |
| `ENCRYPTION_KEY`     | _(derived)_  | Key for encrypting stored Telegram bot tokens. If empty, it is derived from `JWT_SECRET` |
| `NOTIFY_HOUR`        | `9`          | Local hour (in each user's timezone) from which reminders are sent    |
| `NOTIFICATIONS_CRON_ENABLED` | `true` | Run the hourly reminder scheduler                                  |
| `APP_URL`            | _(empty)_    | Public URL of this instance, used for links in reminders             |

Nginx accepts request bodies up to 50 MB. A single request can carry up to 10 files, and each file is limited to `MAX_FILE_SIZE_MB`. If you raise `MAX_FILE_SIZE_MB` above about 45, also raise `client_max_body_size` in [frontend/nginx.conf](frontend/nginx.conf).

## Local development

Requirements: Node.js 22+ (24 recommended) and Docker.

1. Start PostgreSQL only. The dev override publishes it on `127.0.0.1:5432`:

   ```bash
   cp .env.example .env
   docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d db
   ```

2. Start the backend on http://localhost:3000:

   ```bash
   cd backend
   cp .env.example .env          # match the DB password from the root .env
   npm install
   npx prisma migrate deploy     # or `npm run prisma:migrate` while changing the schema
   npm run dev
   ```

3. Start the frontend on http://localhost:5173. Vite proxies `/api` to the backend.

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

### Useful scripts

| Where      | Command                  | What it does                                            |
| ---------- | ------------------------ | ------------------------------------------------------- |
| `backend`  | `npm run dev`            | API with hot reload (tsx)                               |
| `backend`  | `npm test`               | Integration tests (Vitest, real PostgreSQL)             |
| `backend`  | `npm run prisma:migrate` | Create/apply a migration after editing `schema.prisma`  |
| `backend`  | `npm run prisma:studio`  | Browse the database                                     |
| both       | `npm run build`          | Production build                                        |
| both       | `npm run lint`           | ESLint                                                  |
| both       | `npm run format`         | Prettier (shared config in `.prettierrc.json`)          |

### Tests

The backend has integration tests that boot the full Fastify app against a real PostgreSQL database. They cover:

- auth
- university, program and application CRUD
- per-user data isolation
- dashboard filtering and sorting
- uploading, downloading and deleting files attached to comments, including disk cleanup and rejection of invalid files
- notification settings (token encryption and masking), the Telegram client's error handling, and the reminder schedule: timezones, catch-up, no duplicates, retries and exclusions. Telegram itself is replaced by a fake
- status history (system comments and Telegram), tags (CRUD, isolation, filtering) and global search
- scholarships (CRUD, isolation, application links) and their reminders, email snippets, and the relocation checklist defaults
- the eligibility rules (GPA scales, best valid score, expiry on the deadline), the profile API, and eligibility in program and application responses

```bash
cd backend
# Uses TEST_DATABASE_URL, or DATABASE_URL with "_test" appended to the database name.
# The database is created and migrated automatically. Its name must contain "test".
npm test
```

Tests never wipe the database: every test registers its own random user. Uploaded test files go to `backend/test-uploads/`, which is cleaned after each run.

## API

Interactive docs are served at **`/api/docs`**, and the raw OpenAPI spec at `/api/docs/json`.

Authenticate with `POST /api/auth/login`. The response sets an httpOnly cookie and also returns a JWT that scripts can send as `Authorization: Bearer <token>`.

| Resource     | Endpoints                                                                                                   |
| ------------ | ----------------------------------------------------------------------------------------------------------- |
| Auth         | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`                              |
| Universities | `GET/POST /universities`, `GET/PATCH/DELETE /universities/:id`, `POST /universities/:id/archive\|unarchive` |
| Programs     | `GET/POST /universities/:id/programs`, `GET/PATCH/DELETE /programs/:id`                                     |
| Applications | `GET/POST /applications` (filters: `status`, `country`, `tags`, `q`, `sort`), `GET/PATCH/DELETE /applications/:id`  |
| Comments     | `GET/POST /applications/:id/comments` (JSON or multipart with files), `PATCH/DELETE /comments/:id`          |
| Documents    | `GET/POST /applications/:id/documents`, `GET/PATCH/DELETE /documents/:id`, `GET /documents/:id/download`    |
| Tags         | `GET/POST /tags`, `PATCH/DELETE /tags/:id`; set an application's tags with `tagIds` (and the relocation checklist with `relocationChecklist`) on `PATCH /applications/:id` |
| Search       | `GET /search?q=` (grouped results)                                                                          |
| Profile      | `GET/PUT /profile`, `POST /profile/test-scores`, `PATCH/DELETE /profile/test-scores/:id`                     |
| Scholarships | `GET/POST /scholarships` (filters: `status`, `applicationId`), `GET/PATCH/DELETE /scholarships/:id`      |
| Snippets     | `GET/POST /snippets`, `PATCH/DELETE /snippets/:id`                                                          |
| Settings     | `GET/PUT /settings/notifications`, `POST /settings/notifications/test`, `POST /settings/notifications/connect[/check]` |

## Security

- Passwords are hashed with bcrypt (cost 12). Sessions use signed JWTs in an `httpOnly`, `SameSite=Lax` cookie. Login and registration are rate-limited.
- Every query is scoped to the authenticated user. Another user's IDs return `404`.
- Uploads must pass three checks: the extension must be on the allow-list, the declared MIME type must match, and the file's leading bytes must match its type. Files are stored under random UUID names, which rules out path traversal and filename collisions. They are served only through authenticated endpoints, with `nosniff` and an RFC 6266 `Content-Disposition` header.
- Markdown is rendered without raw HTML, and URLs are restricted to `http(s)`. Nginx sends a strict Content-Security-Policy.
- The containers run as non-root users, and PostgreSQL is not exposed outside the Docker network.

## Project structure

```
.
├── backend/
│   ├── prisma/               # schema.prisma + migrations
│   ├── src/
│   │   ├── config/env.ts     # Zod-validated environment
│   │   ├── plugins/          # JWT cookie/bearer auth, reminder scheduler
│   │   ├── routes/           # auth, universities, programs, applications, comments, documents
│   │   ├── schemas/          # Zod request schemas
│   │   ├── services/         # file storage & validation, cleanup, Telegram, reminders, encryption
│   │   ├── app.ts            # Fastify app factory
│   │   └── server.ts         # entry point
│   ├── tests/                # Vitest integration tests
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── api/              # fetch client, types, TanStack Query hooks
│   │   ├── components/       # UI primitives + feature components
│   │   └── pages/            # dashboard, universities, detail pages, auth
│   ├── nginx.conf
│   └── Dockerfile
├── docker-compose.yml        # production stack
├── docker-compose.dev.yml    # dev override (exposes PostgreSQL)
└── .env.example
```

## License

[MIT](LICENSE)
