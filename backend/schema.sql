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
  sensor_type text not null,                 -- e.g. temp, ph, ammonia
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
