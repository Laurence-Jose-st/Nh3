# amoNHa

A web dashboard that shows live and historical water-quality readings from an IoT device (a simulator publishes fake readings until the real device exists). The owner works step by step on GitHub: one branch and one pull request per piece of work.

## Stack

- Backend (`backend/`): Node.js and Express. Files: `index.js`, `db.js`, `auth.js`, `devices.js`, `alerts.js`, `limits.js`, `mailer.js`, `schema.sql`, `scripts/`.
- Frontend (`frontend/`): React, Vite, Tailwind CSS v4 (design tokens in `frontend/src/index.css` under `@theme`), react-router-dom, Recharts. Fonts: Inter and Poppins SemiBold (`font-display`).
- Database: Supabase Postgres. MQTT broker: EMQX (TLS, port 8883). Backend hosting: Render. Frontend hosting: Vercel. Not deployed yet.
- Email: Gmail API (`mailer.js`). The Google OAuth app is in Testing mode, so its refresh token expires about every 7 days (`invalid_grant`). Fix at deployment: publish the app, get a new token, or use a sending service.

## Rules that always apply

1. Mobile first. The phone layout is the base style; larger screens are added with `sm:`, `md:`, `lg:`.
2. Never commit `.env` files. `.env.example` has empty values for secrets (harmless defaults may have values). Never paste tokens, passwords or connection strings into chats, issues, prompts or screenshots. In PowerShell use `Read-Host -AsSecureString` for passwords.
3. The browser never talks to the MQTT broker or the database. Only the backend does.
4. Gmail secrets (`GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`) live only in `backend/.env` locally and in Render's environment later. Never in the repo, the frontend, Vercel, chat or issues.
5. When delivering files to the owner: say the exact destination folder of each file (Windows paths such as `D:\Downloads\amonha\frontend\src\components\`) and give short step-by-step "how to check" instructions for the browser.
6. The owner works on Windows with PowerShell.

## Decisions already made

- One owner per device. Limits per device and sensor. One alert per excursion. A device is "online" if it sent a reading within 2 minutes. Device codes keep the `NH3-` prefix; the admin registers each code.
- Auth: access JWT (15 minutes, kept in memory) plus an HttpOnly refresh-token cookie (`refresh_token`, path `/api/auth`), hashed and rotated. "Stay signed in" = 30 days, otherwise a session. Sign in by email only. Email verification and password reset use `email_tokens`.
- Passwords: at least 8 characters with a letter and a number (at most 72 bytes). The seeded admin password must be 12 or more characters.
- Admin is by role (RBAC) and a seed script. Admins never get the welcome tour.
- Users: `publicUser` in `backend/auth.js` returns id, email, emailVerified, role, mustChangePassword, displayName, timeZone, avatar, profileDone, onboardingHidden, createdAt.
- Profile page: the email is hidden by default (eye button). "Change" opens a box with "Email me a link" (`POST /api/auth/password-link`) or "Use my current password". The forced first-sign-in password change and the profile setup step stay standalone pages.
- Welcome tour: a menu tour (7 steps) driven by `TourProvider` and `lib/tour.js`; saved with `POST /api/auth/onboarding`.

## Design

Colours: canvas `#f4f8fe`, ink `#0f2a52`, muted `#4f6283`, line `#dce7f5`, field `#7a8eb0`, brand `#1e6fe0`, brand-dark `#1558ba`, brand-soft `#e8f2ff`, brand-ink `#1557b1`, sun `#ffd93d`. Buttons are 44 px high with 12 px corners (`components/buttons.js`). Text fields are 44 px high with 10 px corners. Cards have 20 px corners, padding 20 px on phones and 24 px from `sm`. Card titles are 22 px. Figma frames are exported as images by the owner; do not guess what a frame shows if you cannot see it.

## Workflow

Each piece of work: a new branch from `main`, a small pull request, PR text ends with `Closes #<issue>` or `Part of #<issue>`.

```
git checkout main; git pull; git checkout -b <branch>
... change files ...
git status; git add .; git commit -m "<message>"; git push -u origin <branch>
```

After the merge: `git checkout main; git pull; git branch -d <branch>; git remote prune origin`. LF/CRLF warnings are harmless. `package.json` and `package-lock.json` belong to the owner.

## What is next (milestone 5)

- Done (January 2, 2027): #13 (tests and security checklist), GitHub Actions on every pull request, #12 (verify the displayed values).
- #15: the real device and deployment. Work through part 3 of `docs/security-checklist.md`, which includes the database certificate (finding 7). Set `APP_URL` and the `GMAIL_*` variables in Render.
  - Email: the Google token expires about January 9, 2027, and again about every 7 days, until the OAuth app is published. Publishing needs a homepage URL and a privacy policy URL on Google's Branding page. So the order is: add a Privacy page, deploy the frontend, fill in the Branding page, publish the app, get a new token.
  - Device messages: values are plain numbers without quotes (`"temp": 28.1`, not `"temp": "28.1"`), and `timestamp` is in UTC, from a clock set over the internet.
  - Device units: values must be in the units the website shows: `temp` in °C, `humidity` in %, `ammonia` and `chlorine` in mg/L, `ph` without a unit. The backend does not convert units.
- Leftovers: About and Home pages (no frames), move the project out of `Downloads`, rename the Figma file, remove `ADMIN_PASSWORD` from `backend/.env`.
- The project Doc lists user stories. US-18 and US-19 appear twice on purpose (closed GitHub issues use the old numbers); use issue numbers to tell them apart.
