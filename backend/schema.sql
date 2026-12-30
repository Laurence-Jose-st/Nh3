-- IoT Sensor Dashboard: starting schema (US-02)
-- Run this in the Supabase SQL Editor.

-- Devices: one row per device (real or simulated)
create table if not exists devices (
  id          bigint generated always as identity primary key,
  device_code text not null unique,          -- e.g. NH3-123 or NH3-SIM-001
  name        text,
  location    text,
  created_at  timestamptz not null default now()
);

-- Readings: one row per sensor value
create table if not exists readings (
  id          bigint generated always as identity primary key,
  device_code text not null references devices (device_code) on delete cascade,
  sensor_type text not null,                 -- e.g. temp, ph, ammonia, humidity, chlorine
  value       numeric not null,
  recorded_at timestamptz not null,          -- timestamp sent by the device
  created_at  timestamptz not null default now()  -- when the backend saved it
);

-- Fast lookups for the dashboard (latest value) and history (date filter)
create index if not exists readings_device_sensor_time_idx
  on readings (device_code, sensor_type, recorded_at desc);

-- Test device used by the simulator
insert into devices (device_code, name, location)
values ('NH3-SIM-001', 'Simulated device', 'Development')
on conflict (device_code) do nothing;

-- ============================================================
-- M2: accounts, sessions, and device ownership
-- ============================================================

create table if not exists users (
  id                   bigint generated always as identity primary key,
  username             text not null unique,              -- stored in lower case
  password_hash        text not null,                     -- bcrypt hash, never the password
  role                 text not null default 'user' check (role in ('user', 'admin')),
  must_change_password boolean not null default false,
  created_at           timestamptz not null default now()
);

-- Refresh tokens are stored as hashes. Each use revokes the old token and issues a new one.
create table if not exists refresh_tokens (
  id          bigint generated always as identity primary key,
  user_id     bigint not null references users (id) on delete cascade,
  token_hash  text not null unique,
  expires_at  timestamptz not null,
  revoked_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists refresh_tokens_user_idx on refresh_tokens (user_id);

-- One owner per device: device_code is unique, so a second claim fails.
create table if not exists user_devices (
  user_id     bigint not null references users (id) on delete cascade,
  device_code text not null unique references devices (device_code) on delete cascade,
  linked_at   timestamptz not null default now(),
  primary key (user_id, device_code)
);

-- Supabase exposes public tables through its own web API. Turning on row level security
-- with no policies blocks that API for every table. The backend connects as the database
-- owner, so it keeps working. Check the Table Editor shows "RLS enabled" afterwards.
alter table devices        enable row level security;
alter table readings       enable row level security;
alter table users          enable row level security;
alter table refresh_tokens enable row level security;
alter table user_devices   enable row level security;

-- ============================================================
-- M4: sensor limits and alerts (US-08, US-09)
-- ============================================================

-- Safe range per device and sensor. Either side can be left empty (for example only a maximum).
create table if not exists sensor_limits (
  device_code text not null references devices (device_code) on delete cascade,
  sensor_type text not null,
  min_value   numeric,
  max_value   numeric,
  updated_by  bigint references users (id) on delete set null,
  updated_at  timestamptz not null default now(),
  primary key (device_code, sensor_type),
  check (min_value is not null or max_value is not null),
  check (min_value is null or max_value is null or min_value < max_value)
);

-- One row per excursion: opened when a value leaves its range, resolved when it comes back.
create table if not exists alerts (
  id            bigint generated always as identity primary key,
  device_code   text not null references devices (device_code) on delete cascade,
  sensor_type   text not null,
  direction     text not null check (direction in ('high', 'low')),
  limit_value   numeric not null,            -- the limit that was crossed
  trigger_value numeric not null,            -- the reading that opened the alert
  peak_value    numeric not null,            -- the most extreme reading while it was open
  opened_at     timestamptz not null,
  resolved_at   timestamptz,
  resolved_value numeric
);
-- A device can have only one open alert per sensor, even if two readings arrive at once.
create unique index if not exists alerts_one_open_idx
  on alerts (device_code, sensor_type) where resolved_at is null;
create index if not exists alerts_device_opened_idx on alerts (device_code, opened_at desc);

alter table sensor_limits enable row level security;
alter table alerts        enable row level security;

-- ============================================================
-- M5: real accounts (email sign in, verification, password reset)
-- Safe to run again. Existing accounts keep working only after they get an email:
--   update users set email = 'you@example.com', email_verified_at = now() where username = 'admin';
-- ============================================================

alter table users add column if not exists email             text;
alter table users add column if not exists email_verified_at timestamptz;
-- New accounts sign in with their email, so the old username is optional now.
alter table users alter column username drop not null;
-- One account per address, whatever the capital letters.
create unique index if not exists users_email_key on users (lower(email));

-- One row per link sent by email. Only a hash of the token is stored.
create table if not exists email_tokens (
  id          bigint generated always as identity primary key,
  user_id     bigint not null references users (id) on delete cascade,
  purpose     text not null check (purpose in ('verify', 'reset')),
  token_hash  text not null unique,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists email_tokens_user_purpose_idx on email_tokens (user_id, purpose, created_at desc);
alter table email_tokens enable row level security;

-- ============================================================
-- M6: "Stay signed in on this device" (US-19)
-- Safe to run again. Sessions that already exist count as remembered, as they were before.
-- ============================================================
alter table refresh_tokens add column if not exists remember boolean not null default true;

-- ============================================================
-- M7: profile (US-20)
-- Safe to run again. profile_done_at is set when the one-time profile step is saved or skipped.
-- ============================================================
alter table users add column if not exists display_name    text;
alter table users add column if not exists time_zone       text;
alter table users add column if not exists avatar          text;
alter table users add column if not exists profile_done_at timestamptz;

-- ============================================================
-- M8: Getting started checklist (US-21)
-- Safe to run again. Set when the person hides the checklist; null means it is shown.
-- ============================================================
alter table users add column if not exists onboarding_hidden_at timestamptz;
