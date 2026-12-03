-- Employees and managers
CREATE TABLE users (
  id                  SERIAL PRIMARY KEY,
  email               TEXT NOT NULL UNIQUE,
  password_hash       TEXT NOT NULL,
  full_name           TEXT NOT NULL,
  position            TEXT,
  role                TEXT NOT NULL DEFAULT 'employee' CHECK (role IN ('employee', 'manager')),
  annual_leave_days   INTEGER NOT NULL DEFAULT 26 CHECK (annual_leave_days >= 0),
  active              BOOLEAN NOT NULL DEFAULT true,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Absence requests (vacation, on-demand leave, sick leave, unpaid leave)
CREATE TABLE leave_requests (
  id              SERIAL PRIMARY KEY,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type            TEXT NOT NULL CHECK (type IN ('vacation', 'on_demand', 'sick', 'unpaid')),
  start_date      DATE NOT NULL,
  end_date        DATE NOT NULL,
  working_days    INTEGER NOT NULL CHECK (working_days >= 0),
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  reason          TEXT,
  source          TEXT NOT NULL DEFAULT 'app' CHECK (source IN ('app', 'inbound_webhook')),
  decided_by      INTEGER REFERENCES users(id),
  decided_at      TIMESTAMPTZ,
  decision_note   TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);
CREATE INDEX leave_requests_user_dates ON leave_requests (user_id, start_date, end_date);
CREATE INDEX leave_requests_status ON leave_requests (status);

-- Schedule: one shift per employee per day
CREATE TABLE shifts (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date        DATE NOT NULL,
  start_time  TIME NOT NULL,
  end_time    TIME NOT NULL,
  note        TEXT,
  -- needs_cover = the employee has an approved absence, someone has to cover the shift
  status      TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'needs_cover')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, date),
  CHECK (end_time > start_time)
);
CREATE INDEX shifts_date ON shifts (date);

-- Outbound webhook subscriptions (Slack, Discord, n8n, Make, another company system...)
CREATE TABLE webhook_subscriptions (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  url         TEXT NOT NULL,
  secret      TEXT NOT NULL,
  events      TEXT[] NOT NULL,
  active      BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Delivery queue and history. The worker takes jobs from it and retries failed ones.
CREATE TABLE webhook_deliveries (
  id                SERIAL PRIMARY KEY,
  subscription_id   INTEGER NOT NULL REFERENCES webhook_subscriptions(id) ON DELETE CASCADE,
  event             TEXT NOT NULL,
  payload           JSONB NOT NULL,
  status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'delivered', 'failed')),
  attempts          INTEGER NOT NULL DEFAULT 0,
  response_status   INTEGER,
  last_error        TEXT,
  next_attempt_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  delivered_at      TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX webhook_deliveries_queue ON webhook_deliveries (next_attempt_at) WHERE status = 'pending';

-- Makes sure a scheduled job (e.g. the daily digest) runs once a day, also after a restart.
CREATE TABLE job_runs (
  job       TEXT NOT NULL,
  run_date  DATE NOT NULL,
  ran_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (job, run_date)
);
