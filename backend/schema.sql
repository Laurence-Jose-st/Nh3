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