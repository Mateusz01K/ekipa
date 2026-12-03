# Ekipa: shift schedule, leave requests and cover for a small company

A web app for a team that works in shifts (warehouse, shop, production). An employee asks for leave in
the app instead of on paper. The manager approves it with one click, and the app checks the schedule on
its own: shifts on the days of the absence are marked as **needing cover**, and other company systems
(Slack, n8n/Make, an HR system) are notified through **webhooks**.

The user interface is in Polish, because the app is meant for Polish teams (Polish public holidays,
Polish leave types). Code, comments and docs are in English.

**Stack:** Node.js + Express · PostgreSQL (plain SQL) · React + Vite · Docker Compose · nginx

---

## The problem

In small companies leave often works like this: a note or a text message to the manager, then a manual
fix of the schedule in Excel, and everyone finds out about the missing person on the morning of the shift.
Ekipa connects these steps:

1. An employee files a request. The app counts working days (no weekends or holidays) and checks the leave balance.
2. The manager sees the request together with the employee's balance and approves or rejects it.
3. After approval, the shifts on those days get the "needs cover" status.
4. A webhook goes to the connected systems (e.g. a message in the team channel).
5. The manager assigns cover. The app only suggests people who are free that day.
6. Every morning an automatic digest goes out: who is absent, which shifts are short, how many requests wait.

Sick leave can also come **from outside**: an HR system or a form sends a signed inbound webhook,
and the app records the absence right away and marks the shifts for cover.

## Features

| Area | What is done |
|---|---|
| Login | JWT, passwords hashed with bcrypt, roles: employee / manager |
| Leave | 4 types (vacation, on-demand, sick leave, unpaid), live working-day count, cancelling |
| Rules | Polish public holidays computed automatically (including Easter and Christmas Eve since 2025), annual balance, max 4 on-demand days, no overlapping requests |
| Approvals | A manager cannot approve their own request; sick leave and on-demand leave need no approval |
| Schedule | Week view, adding and editing shifts, no shifts on absence days, assigning cover |
| Outbound webhooks | Subscriptions with chosen events, HMAC signature, queue in the database, retries with growing delay, delivery log, manual retry, "ping" test |
| Inbound webhook | `POST /api/inbound/sick-leave`: sick leave from another system, signature and timestamp check |
| Automations | Morning digest at a set hour (once a day, also after a restart), manual send from the panel |
| Deployment | Docker Compose: database, API, frontend behind nginx and a test webhook receiver |

## Architecture

```
 browser ──► nginx (web) ──► /api ──► Express (api) ──► PostgreSQL
                │                         │
           React files            webhook worker ──► Slack / n8n / HR system
                                  scheduler (digest)
 HR system ──► /api/inbound/sick-leave (HMAC signature)
```

```
api/
  src/
    app.js              Express setup, routing, error handling
    index.js            startup: migrations, server, webhook worker, scheduler
    db/                 connection pool, SQL migrations, demo data (seed)
    lib/                dates and holidays, JWT, validation (zod), HTTP errors
    routes/             auth, employees, leaves, shifts, webhooks, inbound
    services/           business logic: leave, rules, webhooks, digest
  test/                 unit tests (node:test)
web/
  src/pages/            Dashboard, MyLeaves, Schedule, Approvals, Team, Webhooks
tools/
  webhook-receiver/     simple receiver for testing webhooks
  send-sick-leave.mjs   HR system simulation (inbound webhook)
```

### Technical decisions

- **Plain SQL instead of an ORM.** The queries are easy to read and it is clear what happens in the
  database: `daterange && daterange` finds overlapping dates, `SUM ... FILTER (WHERE ...)` computes the
  leave balance, `ON CONFLICT` is used for the schedule and the digest.
- **Transactions and locks.** Filing a request locks the employee row (`SELECT ... FOR UPDATE`), so two
  requests sent at the same moment cannot exceed the balance together.
- **Webhooks through a queue in the database (outbox pattern).** The event is stored in the same
  transaction as the data change. If the transaction rolls back, no notification goes out. A separate
  worker sends them in the background, so a slow receiver does not slow down the app. `FOR UPDATE SKIP LOCKED`
  lets several API instances run without double deliveries.
- **Retries.** A failed delivery goes back to the queue after 30 s, 1 min, 2 min and 4 min. After 5 attempts
  it gets the `failed` status and can be retried by hand from the panel.
- **Webhook security.** Every request has an `X-Ekipa-Signature` header (HMAC-SHA256 of `timestamp.body`).
  The inbound webhook rejects a bad signature and requests older than 5 minutes, so a captured request
  cannot be replayed. Signatures are compared with `timingSafeEqual`.
- **Dates as `YYYY-MM-DD` text.** `DATE` columns never go through a `Date` object, so the time zone cannot
  move a leave by one day.
- **Rules as pure functions.** `leaveRules.js` and `dates.js` do not touch the database, so they are easy to test.

## Running

Requirements: Docker Desktop (or Node.js 20+ and PostgreSQL without Docker).

```bash
docker compose up --build -d
docker compose exec api node src/db/seed.js   # demo data
```

- App: http://localhost:8080
- Test webhook receiver: http://localhost:4000 (list of received events)

**Demo accounts** (password for all: `ekipa123`, local use only):

| E-mail | Role |
|---|---|
| kierownik@ekipa.local | manager |
| jan@ekipa.local, ola@ekipa.local, piotr@ekipa.local, kasia@ekipa.local | employees |

### Demo scenario (5 minutes)

1. Sign in as the manager. In **Integracje** (integrations) add a webhook `http://receiver:4000/hook` for
   all events and click **Test**. After a few seconds the ping is in the log and on http://localhost:4000.
2. In **Wnioski** (requests) approve Jan's leave. The app shows how many shifts it marked for cover.
3. In **Grafik** (schedule, next week) click the orange cell and assign cover.
4. Report sick leave "from the HR system":
   ```bash
   node tools/send-sick-leave.mjs piotr@ekipa.local 2026-12-07 2026-12-08
   ```
   The sick leave shows up as approved right away, and Piotr's shifts wait for cover.
5. Click **Wyślij poranne podsumowanie teraz** (send the morning digest now) and check the message in the receiver.
6. Stop the receiver (`docker compose stop receiver`), trigger an event and watch the attempt count grow
   in the log. After the receiver starts again, the delivery goes through.

### Without Docker (development mode)

```bash
docker compose up -d db            # or your own PostgreSQL, URL in DATABASE_URL
cd api && npm install && npm run seed && npm run dev
cd web && npm install && npm run dev   # http://localhost:5173, /api is proxied to :3000
```

### Tests

```bash
cd api && npm test
```

The tests cover holidays (Easter, Corpus Christi, Christmas Eve since 2025), working-day counting, leave
rules (balance, on-demand limit, New Year), zod schemas, HMAC signatures and retry delays.

## API (summary)

All endpoints except login, `/health` and `/inbound` need the `Authorization: Bearer <token>` header.

| Method | Path | Description |
|---|---|---|
| POST | `/api/auth/login` | login, returns a JWT |
| GET | `/api/auth/me` | current user |
| GET / POST / PATCH | `/api/employees` | list, add, edit an employee (changes: manager) |
| GET | `/api/employees/:id/balance?year=` | leave balance |
| GET / POST | `/api/leaves` | requests (filters: `status`, `user_id`, `from`, `to`), new request |
| GET | `/api/leaves/preview?start=&end=` | number of working days |
| POST | `/api/leaves/:id/decision` | `{ "decision": "approve" \| "reject", "note" }` (manager) |
| POST | `/api/leaves/:id/cancel` | cancel |
| GET | `/api/shifts/week?date=` | one week of the schedule with absences |
| PUT | `/api/shifts` | add or change a shift (upsert) |
| POST | `/api/shifts/:id/cover` | assign cover |
| DELETE | `/api/shifts/:id` | delete a shift |
| GET / POST / PATCH / DELETE | `/api/webhooks` | webhook subscriptions (manager) |
| POST | `/api/webhooks/:id/test` | test ping |
| GET | `/api/webhooks/deliveries` | delivery log |
| POST | `/api/webhooks/deliveries/:id/retry` | manual retry |
| GET / POST | `/api/automations/digest` | preview / send the digest |
| POST | `/api/inbound/sick-leave` | inbound webhook (HMAC signature) |

### Outbound webhook format

```http
POST /hook
X-Ekipa-Event: leave.approved
X-Ekipa-Timestamp: 1764763200
X-Ekipa-Signature: sha256=5f1c...

{
  "id": 42,
  "event": "leave.approved",
  "occurred_at": "2026-12-03T08:00:00.000Z",
  "text": "Zatwierdzono wniosek. Jan Kowalski: Urlop wypoczynkowy 2026-12-09 – 2026-12-11 (3 dni rob.)",
  "data": { "leave": { "...": "..." } }
}
```

Events: `leave.requested`, `leave.approved`, `leave.rejected`, `leave.cancelled`,
`shift.needs_cover`, `digest.daily` (and `ping` from the Test button). The `text` field is a ready
message for people (in Polish, like the UI), so it can go straight to a chat.

Checking the signature on the receiver side (Node.js):

```js
const expected = crypto.createHmac('sha256', SECRET).update(`${timestamp}.${rawBody}`).digest('hex');
const ok = crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature.replace('sha256=', '')));
```

## Deploying to a server (DigitalOcean)

1. A droplet with the "Docker on Ubuntu" image (the smallest one is enough).
2. `git clone` the repository, `cp .env.example .env` and set strong secrets.
3. `docker compose up -d --build`, then `docker compose exec api node src/db/seed.js` (optional).
4. Put a reverse proxy with HTTPS (e.g. Caddy) in front of the app. Close the database port 5432: remove it
   from `docker-compose.yml` or block it in the DigitalOcean firewall.

## Next steps

- API integration tests on a real database (Testcontainers) and CI in GitHub Actions.
- E-mail notifications to the employee about the decision.
- Schedule export to a calendar (iCal) and to Excel.
- Shift swaps between employees (request → approval).
- Inbound webhook for attendance (e.g. from a time clock card reader).
