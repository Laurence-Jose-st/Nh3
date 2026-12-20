---
name: project-conventions
description: Conventions for the Nh3 repository (Node.js backend, EMQX MQTT over TLS, Supabase Postgres, React + Tailwind frontend, Node simulator). Use for any coding task in this repo, including new features, API endpoints, database changes, and pull requests.
---

# Project conventions: Nh3

A web dashboard that shows live and historical sensor readings from an IoT device. The physical device does not exist yet, so a simulator publishes fake readings. The real device will later use the same topics and message format.

## Repository layout

- `backend/`: Node.js + Express API, MQTT subscriber, database code (`index.js`, `db.js`, `schema.sql`)
- `frontend/`: React (Vite) + Tailwind CSS website
- `simulator/`: Node script that publishes fake readings
- `docs/`: wireframes, client notes, user stories

## Tech stack (do not swap these without asking)

- MQTT broker: EMQX Cloud Serverless, MQTT over TLS on port 8883 only (no plain MQTT, no anonymous login)
- Backend: Node.js, Express, `mqtt`, `pg`, `dotenv`, `cors`
- Database: Supabase Postgres, reached only from the backend through the session pooler string in `DATABASE_URL`
- Frontend: React + Vite + Tailwind CSS (use `@import "tailwindcss";` in `src/index.css` and the `@tailwindcss/vite` plugin)
- Charts: Recharts. Live updates: Socket.IO (planned, not built yet)
- The browser never connects to the MQTT broker or the database. It only calls the backend API.
- Frontend is mobile-first: write the phone layout as the base styles, add larger screens with sm:/md:/lg:, keep tap targets at least 44px tall, use min-h-dvh instead of min-h-screen, and make wide tables scroll inside their own container.

## MQTT contract

- Readings topic: `devices/<device-code>/readings`
- Status topic: `devices/<device-code>/status`, plain text `online` or `offline`, retained, with an MQTT Last Will of `offline`
- Reading payload (JSON, sensor values are numbers):
  `{ "temp": 28.1, "ph": 7.21, "ammonia": 0.11, "timestamp": "2026-12-20T08:30:00.000Z" }`
- Simulator device code: `NH3-SIM-001`. Real devices use codes like `NH3-123`.
- Do not rename topics or payload fields without updating the backend, simulator, and docs together.

## Database

- Tables: `devices` (one row per device code) and `readings` (one row per sensor value: `device_code`, `sensor_type`, `value`, `recorded_at`, `created_at`). Schema is in `backend/schema.sql`.
- Readings from device codes not in `devices` are ignored.
- Use parameterized queries only (`$1`, `$2`). Never build SQL by joining strings.
- Schema changes go in `backend/schema.sql` as safe, re-runnable statements, and are mentioned in the pull request.

## Existing API

- `GET /health`
- `GET /api/devices`
- `GET /api/devices/:code/latest`
- `GET /api/devices/:code/history?sensor=&from=&to=&limit=`

Keep new endpoints under `/api`, return JSON, and handle errors with a clear status code and message.

## Environment and secrets

- `backend/.env`: `MQTT_URL`, `MQTT_USERNAME`, `MQTT_PASSWORD`, `DATABASE_URL`, `JWT_SECRET`, `PORT`, optional `MQTT_CA_PATH`
- `simulator/.env`: `MQTT_URL`, `MQTT_USERNAME`, `MQTT_PASSWORD`, `DEVICE_CODE`, optional `INTERVAL_MS`, `SPIKE_CHANCE`
- Never commit `.env` files, never print passwords or connection strings in logs, and never put secrets in code, issues, or pull request text.
- When you add a variable, add its name (no value) to the matching `.env.example`.

## Run commands

- Backend: `cd backend && npm run dev`
- Simulator: `cd simulator && npm start`
- Frontend: `cd frontend && npm run dev`

## Workflow

- Work comes from GitHub issues named like `US-04: View latest sensor values`. Read the issue's story, Page, and acceptance condition before coding, and do only that story.
- One branch per story: `feature/<short-name>` or `fix/<short-name>`. Never push straight to `main`.
- Open a pull request that says `Closes #<issue number>`, explains what changed, and says how to test it.
- Keep pull requests small. Do not refactor unrelated code.

## Out of scope for version 1

Do not build: device control from the website, SMS/email/push notifications, multiple-device management beyond what the issue asks, machine learning, a native mobile app, dark mode, Google sign-in, or Prisma or other ORMs.

## Definition of done

- The acceptance condition from the issue works.
- It was tested against the simulator (`NH3-SIM-001`), not real credentials.
- No secrets in the diff, and `.env.example` is updated if variables changed.
- The pull request is open and linked to the issue.