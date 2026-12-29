<p align="center">
  <img src="docs/logo/amoNHa.svg" alt="amoNHa logo" width="420" />
</p>

# amoNHa

A web dashboard that shows live and past readings from water quality sensors. Devices publish their values over MQTT (TLS), a Node.js backend saves them in a PostgreSQL database, and the React website shows them, with alerts when a reading goes out of range.

The website was built first with a data simulator, because the physical IoT device was not ready. The real device will connect later using the same topic and message format.

## Features

- **Accounts:** sign up and log in with a username and password (no email). Roles: user and admin.
- **Devices:** an admin registers a device code (for example `NH3-123`). A user links it to their account by entering the code and passing the setup checks: valid code, device online, correct readings and settings. Each device has one owner.
- **Dashboard:** the latest value of each sensor with a Normal, Warning or Critical status, an Online or Offline badge for the device, a trend chart and the latest alerts. It refreshes every few seconds.
- **History:** pick a date range and a sensor, see the trend chart and a paged table of readings, and export the readings as a CSV file.
- **Settings:** set the acceptable minimum and maximum of each sensor for a device, and see all your devices. Email alerts are planned for later.
- **Alerts:** one alert each time a reading goes outside its limits, with the peak value.
- **Sensors:** temperature, humidity, pH, ammonia and chlorine.
- **Responsive layout:** designed for phones first, then tablets and desktops. Times are shown in the user's local time.
- **Simulator:** publishes fake readings, so the website can be tested without hardware.

A device counts as online when it has sent a reading in the last 2 minutes (configurable).

## How it works

```
Device or simulator --MQTT over TLS--> EMQX broker --> Backend (Node.js + Express) --> PostgreSQL (Supabase)
                                                              ^
                                            Website (React) --+  asks the backend through the REST API
```

- Only the backend talks to the broker and the database. The browser never does.
- The website keeps its login in two parts: a short-lived access token in memory and a refresh token in an HttpOnly cookie.
- Every device route checks that the signed-in user owns the device or is an admin.

## Tech stack

| Layer | Choice |
|---|---|
| MQTT broker | EMQX (MQTT over TLS, port 8883) |
| Backend | Node.js + Express, `mqtt`, `pg` |
| Database | PostgreSQL on Supabase |
| Authentication | JWT access token + HttpOnly refresh cookie, passwords hashed with bcrypt, roles (user and admin) |
| Security | `helmet`, `cors`, rate limiting, input checks |
| Frontend | React (Vite), Tailwind CSS, React Router |
| Charts | Recharts |
| Simulator | Node.js script using `mqtt` |
| Hosting | Render (backend); the website host is still to be decided |
| Design | Figma |
| Planning | GitHub Issues, Projects (Kanban) and milestones |

## Project structure

```
amonha/
├── .agents/        Instructions for the Devin coding agent
├── backend/        Express API, MQTT subscriber, database schema (schema.sql), admin seed script
├── frontend/       React + Vite + Tailwind website
├── simulator/      Script that publishes fake sensor readings
├── docs/           Logo, wireframes, Figma links, client notes and user stories
├── .gitignore
└── README.md
```

## Getting started

You need Node.js, a PostgreSQL database (a free Supabase project works) and an MQTT broker account (a free EMQX Cloud deployment works).

1. **Database.** Open the SQL editor of your database and run `backend/schema.sql`.
2. **Backend.**
   ```bash
   cd backend
   npm install
   cp .env.example .env     # then fill in the values (see the table below)
   npm start
   ```
3. **First admin.** Set `ADMIN_USERNAME` and `ADMIN_PASSWORD` in your shell for one run, then:
   ```bash
   node scripts/seed-admin.js
   ```
4. **Website.**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
5. **Simulator.** In another terminal:
   ```bash
   cd simulator
   npm install
   node index.js
   ```
   The simulator publishes to the topic `devices/<DEVICE_CODE>/readings`. The message format is in `simulator/index.js`.

Then open the website, sign up, and use the admin account to register the simulator's device code (`NH3-SIM-001`) so you can link it.

### Environment variables

Copy each `.env.example` to `.env` in the same folder and fill in the values. **Never commit `.env`**, and never paste secrets into issues, chats or screenshots.

| Variable | Used by | Purpose |
|---|---|---|
| `MQTT_URL`, `MQTT_USERNAME`, `MQTT_PASSWORD` | backend, simulator | Broker address (`mqtts://...:8883`) and login. Required. |
| `MQTT_CA_PATH` | backend, simulator | Optional path to the broker's CA certificate |
| `DATABASE_URL` | backend | Database connection string. Required. |
| `DATABASE_SSL` | backend | Turn on SSL for the database connection |
| `JWT_SECRET` | backend | Secret for signing tokens. Required. Use a long random value. |
| `JWT_ISSUER`, `JWT_AUDIENCE` | backend | Optional token checks |
| `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_DAYS` | backend | Token lifetimes (defaults: 15m and 7 days) |
| `COOKIE_SAMESITE` | backend | Cookie setting for the refresh token |
| `FRONTEND_ORIGIN` | backend | Website address allowed by CORS |
| `PORT` | backend | Port of the API (default 3000) |
| `ONLINE_WINDOW_SECONDS`, `OFFLINE_GRACE_SECONDS` | backend | When a device counts as online (defaults: 120 and 3) |
| `EXPECTED_SENSORS` | backend | Sensors a device must report, for example `temp,humidity,ph,ammonia,chlorine` |
| `EXPORT_MAX_ROWS` | backend | Largest CSV export (default 100000) |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | seed script | First admin account |
| `DEVICE_CODE`, `INTERVAL_MS`, `SPIKE_CHANCE` | simulator | Device to simulate, publish interval and chance of an out-of-range spike |
| `VITE_API_URL` | frontend | Address of the API (default `http://localhost:3000`) |

## Design

The screens are designed in Figma and built mobile first. The colours, fonts and spacing live in one place, `frontend/src/index.css`, so a change there updates every page. The blue, yellow and white come from the logo.

Wireframes: https://www.figma.com/design/Z9tqaFUHmnddpQGfG7fUgo/Sample-Nh3-Website?t=cwvobGl2YqJUwAR5-1

## Project status

Done: simulator, MQTT subscriber, storage, accounts and roles, device linking with setup checks, dashboard, history with chart and CSV export, limits and alerts.

In progress: the interface redesign.

Next: checking that the displayed values are correct, error and security tests, connecting the real device, and deployment.

Work is planned with GitHub issues and milestones. Each story or issue gets its own branch and pull request.

## A note on names

The product is called **amoNHa**. Device codes keep their `NH3-` prefix (for example `NH3-123`), because that is the code format of the devices themselves.
