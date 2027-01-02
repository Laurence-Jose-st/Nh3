<p align="center">
  <img src="docs/logo/amoNHa.svg" alt="amoNHa logo" width="420" />
</p>

# amoNHa

A web dashboard that shows live and past readings from water quality sensors. Devices publish their values over MQTT (TLS), a Node.js backend saves them in a PostgreSQL database, and the React website shows them, with alerts when a reading goes out of range.

The website was built first with a data simulator, because the physical IoT device was not ready. The real device will connect later using the same topic and message format.

## Features

- **Accounts:** sign up and sign in with an email address and a password. A link sent by email confirms the address, and another one resets a forgotten password. "Stay signed in" keeps a device signed in for 30 days. Roles: user and admin.
- **Profile:** a display name, a time zone and a picture, and a way to change the password. New users get a short welcome tour.
- **Devices:** an admin registers a device code (for example `NH3-123`). A user with a confirmed email address links it to their account by entering the code and passing the setup checks: valid code, device online, correct readings and settings. Each device has one owner, and a new owner does not see the readings of the previous one.
- **Dashboard:** the latest value of each sensor with a Normal, Warning or Critical status, an Online or Offline badge for the device, a trend chart and the latest alerts. It refreshes every few seconds.
- **History:** pick a date range and a sensor, see the trend chart and a paged table of readings, and export the readings as a CSV file.
- **Device settings:** set the acceptable minimum and maximum of each sensor, for each device. Email alerts are planned for later.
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

Backend --HTTPS--> Gmail API --> emails with a link (confirm an address, reset a password)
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
| Email | Gmail API |
| Frontend | React (Vite), Tailwind CSS, React Router |
| Charts | Recharts |
| Simulator | Node.js script using `mqtt` |
| Tests | `node --test` with an in-memory PostgreSQL (backend), Vitest and Testing Library (frontend) |
| Hosting | Render (backend) and Vercel (website); not deployed yet |
| Design | Figma |
| Planning | GitHub Issues, Projects (Kanban) and milestones |

## Project structure

```
amonha/
├── .agents/        Instructions for the Devin coding agent
├── .github/        GitHub Actions: runs the tests on every pull request
├── backend/        Express API, MQTT subscriber, database schema (schema.sql), admin seed script, tests
├── frontend/       React + Vite + Tailwind website, tests
├── simulator/      Script that publishes fake sensor readings
├── docs/           Logo, and the tests and security checklist
├── .gitignore
└── README.md
```

## Getting started

You need Node.js 26 (the version this project is tested with), a PostgreSQL database (a free Supabase project works) and an MQTT broker account (a free EMQX Cloud deployment works).

1. **Database.** Open the SQL editor of your database and run `backend/schema.sql`.
2. **Backend.**
   ```bash
   cd backend
   npm install
   cp .env.example .env     # then fill in the values (see the table below)
   npm start
   ```
3. **First admin.** Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` (12 characters or more) in `backend/.env`, then run this in the `backend` folder:
   ```bash
   npm run seed:admin
   ```
   Remove `ADMIN_PASSWORD` from `backend/.env` afterwards. The admin chooses a new password at the first sign-in.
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
   cp env.example .env      # then fill in the values
   npm start
   ```
   The simulator publishes to the topic `devices/<DEVICE_CODE>/readings`. The message format is in `simulator/index.js`.

Then open the website (`http://localhost:5173`) and:

1. Sign in as the admin and register the simulator's device code (`NH3-SIM-001`) under **Admin Devices**.
2. Sign out, sign up with your own email address, and open the link in the email. Without the `GMAIL_*` settings no email is sent: the backend prints it in its window instead (only outside production).
3. Sign in and choose **Devices > Add device**.

### Environment variables

The settings are in `backend/.env` and `simulator/.env`, copied from the example files in the steps above. The website needs none on your own computer. **Never commit `.env`**, and never paste secrets into issues, chats or screenshots.

| Variable | Used by | Purpose |
|---|---|---|
| `MQTT_URL`, `MQTT_USERNAME`, `MQTT_PASSWORD` | backend, simulator | Broker address (`mqtts://...:8883`) and login. Required. |
| `MQTT_CA_PATH` | backend, simulator | Optional path to the broker's CA certificate |
| `DATABASE_URL` | backend | Database connection string. Required. |
| `DATABASE_SSL` | backend | The connection uses SSL unless this is `false` |
| `JWT_SECRET` | backend | Secret for signing tokens. Required. Use a long random value. |
| `JWT_ISSUER`, `JWT_AUDIENCE` | backend | Optional names written into the tokens and checked |
| `ACCESS_TOKEN_TTL` | backend | How long an access token works (default 15m) |
| `REFRESH_TOKEN_DAYS`, `SESSION_TOKEN_HOURS` | backend | How long a person stays signed in, with and without "Stay signed in" (defaults: 30 days and 24 hours) |
| `COOKIE_SAMESITE` | backend | Cookie setting for the refresh token (default `lax`) |
| `FRONTEND_ORIGIN` | backend | Website address allowed by CORS (default `http://localhost:5173`) |
| `APP_URL` | backend | Website address used in the links in emails |
| `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `GMAIL_SENDER` | backend | Gmail account that sends the emails |
| `MAIL_MODE` | backend | `gmail` or `console` (prints emails instead of sending them). Empty: Gmail if the four values above are set |
| `NODE_ENV` | backend | `production` on the real server |
| `TRUST_PROXY_HOPS` | backend | On the real server: how many proxies Render has in front of the backend (default 1) |
| `PROXY_SECRET` | backend, Vercel | The same long random value in Render and in Vercel. It proves that a request came through the website, so each visitor is counted separately in the request limits |
| `PROXY_CHECK` | backend | `true` opens `/api/proxy-check`, which writes the addresses of a request to the log. Only to find `TRUST_PROXY_HOPS` |
| `PORT` | backend | Port of the API (default 3000) |
| `ONLINE_WINDOW_SECONDS`, `OFFLINE_GRACE_SECONDS` | backend | When a device counts as online (defaults: 120 and 3) |
| `EXPECTED_SENSORS` | backend | Sensors a device must report, for example `temp,humidity,ph,ammonia,chlorine` |
| `EXPORT_MAX_ROWS` | backend | Largest CSV export (default 100000) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | seed script | First admin account |
| `DEVICE_CODE`, `INTERVAL_MS`, `SPIKE_CHANCE` | simulator | Device to simulate, publish interval and chance of an out-of-range spike |
| `VITE_API_URL` | frontend | Optional address of the API. Empty: `http://localhost:3000` with `npm run dev`, and the website's own address when built (Vercel passes `/api` on to Render, see `frontend/vercel.json`) |

## Tests

```bash
cd backend
node --test

cd ../frontend
npx vitest run
```

The tests need no settings and no internet: the database, the broker and Gmail are replaced by pretend ones, and `backend/.env` is never read. `docs/security-checklist.md` lists what they cover, and what has to be checked by hand or at deployment.

GitHub Actions runs these tests, the code style check and the build on every pull request (`.github/workflows/tests.yml`).

## Design

The screens are designed in Figma and built mobile first. The colours, fonts and spacing live in one place, `frontend/src/index.css`, so a change there updates every page. The blue, yellow and white come from the logo.

Wireframes: https://www.figma.com/design/Z9tqaFUHmnddpQGfG7fUgo/Sample-Nh3-Website?t=cwvobGl2YqJUwAR5-1

## Project status

Done: simulator, MQTT subscriber, storage, accounts with email verification and password reset, roles, profile and welcome tour, device linking with setup checks, dashboard, history with chart and CSV export, limits and alerts, tests and security checklist, tests on every pull request.

Next: checking that the displayed values are correct, connecting the real device, and deployment.

Work is planned with GitHub issues and milestones. Each story or issue gets its own branch and pull request.

## A note on names

The product is called **amoNHa**. Device codes keep their `NH3-` prefix (for example `NH3-123`), because that is the code format of the devices themselves.
