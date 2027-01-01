# Tests and security checklist

Issue #13. Part 1 is checked by the automatic tests. Part 2 needs a person. Part 3 has to wait for deployment (#15).

Put an `x` between the brackets (`[x]`) when a check passes. If one fails, leave it open and write what you saw under it.
Never paste a link from an email, a password or a token in this file.

## 1. Automatic tests

```
cd D:\Downloads\amonha\backend
node --test
cd ..\frontend
npx vitest run
```

Result on 1 January 2027: backend 143 tests, 142 passed, 0 failed, 1 known issue (the database certificate, see part 3).
Frontend 75 tests, all passed. `npm audit --omit=dev` found 0 vulnerabilities in backend, frontend and simulator.

| Topic | Test files |
|---|---|
| Sign up, sign in, "Stay signed in", sign out | `sign-in`, `replace-unverified`, `session` |
| Email verification, password reset, password link | `email-links`, `verify-email`, `verify-banner` |
| Change password, profile, temporary password | `account`, `password-forms`, `page-guards` |
| Welcome tour | `tour`, `account` |
| Devices, history, export, a new owner | `devices`, `new-owner` |
| Limits and alerts | `alerts`, `new-owner` |
| Admin-only routes, request limits, secrets, forged tokens | `security`, `production`, `seed-admin` |

The tests use a pretend database, broker and Gmail. That is why part 2 checks the real ones.

## 2. By hand, on your computer

Start the backend, the frontend and the simulator. You need one new email address you can read (with Gmail,
`yourname+test1@gmail.com` also arrives in your own inbox) and a registered device code that nobody owns.

### Real emails

- [x] Sign up with the new address. The email arrives (look in Spam too), and its button opens the site.
- [x] Open the link in a private window. It asks for the password, then says "Email verified".
- [x] Use **Forgot password**. The email arrives, the new password works and the old one does not.
- [x] Open the same reset link again and enter a password. It says "This link doesn't work".
- [x] The emails are easy to read on a phone.

### "Stay signed in"

First turn off "Continue where you left off" (Chrome) or "Open tabs from the previous session" (Edge) in the browser
settings. With that setting on, the browser keeps the session, so the first check would fail without a bug.

- [x] Sign in **without** the tick. Close **all** browser windows and open the site again. You have to sign in.
- [x] Sign in **with** the tick. Close all browser windows and open the site again. You are still signed in.
- [x] Press F12, open **Application > Cookies** and choose the address of the backend. `refresh_token` has a tick under
  HttpOnly. **Local storage** and **Session storage** of the site hold no token.
- [x] Open the site in two tabs and leave them for 20 minutes. Both still work.

### Device, readings and alerts

- [x] Add the device of the simulator with **Add device**. The checks pass and the Dashboard shows its readings.
- [x] In the settings of the device, set a maximum below the current temperature. One alert appears, not one for every reading.
- [x] Set the maximum above the current temperature again. The alert closes.
- [x] Stop the simulator. After about 2 minutes the device is "Offline".
- [x] On the History page, **Export CSV** gives a file that opens in Excel with the right values.

### Phone layout

Press F12 and choose a width of 360 px (also try 768 px and a wide window). On every page: nothing is cut off, nothing
scrolls sideways, and the buttons are easy to tap.

- [x] Sign in, Sign up, Forgot password, Reset password
- [x] The password form of the verification link, and the "Verify your email" banner
- [x] Dashboard, History, Alerts
- [x] Devices, Add device, device settings
- [x] Profile, the "Change" password box, Change password
- [x] The "Sign out?" box, also with the "not signed out yet" message (Network tab set to **Offline**)
- [x] The welcome tour: the Menu opens by itself and each step lights up the right item
- [x] Admin Devices (as the admin)

### Database and secrets

- [x] Run this in the Supabase SQL Editor. Every row says `true`:

  ```sql
  select relname, relrowsecurity from pg_class
  where relnamespace = 'public'::regnamespace and relkind = 'r' order by relname;
  ```

- [x] `ADMIN_PASSWORD` is removed from `backend\.env`.
- [x] `JWT_SECRET` in `backend\.env` is long and random (32 characters or more), not a word or a sentence.

## 3. At deployment (#15)

- [ ] **Database certificate (finding 7).** The connection is encrypted, but the backend does not check who it talks to
  (`rejectUnauthorized: false` in `backend/db.js`). Download the certificate from Supabase and turn the check on.
  The last known-issue test then passes.
- [ ] **One site for the cookie.** Vercel and Render give two different sites. Browsers that block cookies from other
  sites (Safari on iPhone, for example) would then sign people out at every reload. Use one domain for both (such as
  `app.` and `api.`), or let Vercel pass `/api` on to Render. Check it on a real iPhone.
- [ ] Render has `NODE_ENV=production`, a **new** `JWT_SECRET`, `APP_URL` and `FRONTEND_ORIGIN` with the real address, and
  the `GMAIL_*` values. Vercel has only `VITE_API_URL`.
- [ ] The Google app is published, or another sending service is used, so that emails do not stop after 7 days.
- [ ] The request limits count each visitor separately: after 20 wrong passwords on one network, another network can
  still sign in.
- [ ] The site and the backend open with `https://` only, and `refresh_token` also has a tick under Secure.
- [ ] Each device has its own broker account, which can publish only to its own `devices/<code>/` topics. Otherwise one
  device could send readings as another.
- [ ] The real device sends UTC time in its `timestamp`.
- [ ] The device sets its clock from the internet. With a clock that is more than 2 minutes slow, all its readings count
  as late and raise **no alerts**. The backend log then says "sends only late readings".
- [ ] The device sends its values as numbers, without quotes: `"temp": 28.1`, not `"temp": "28.1"`. Other values are not
  saved, and the backend log then says "is not a number".
- [ ] When the backend is asleep or down, opening the site says so, instead of showing the sign-in page.
- [ ] Repeat "Real emails" and "Stay signed in" from part 2 on the real address.

## Decided to leave as it is

- There is no limit on failed sign-ins per account, only per network (20 in 15 minutes).
- Until an address is verified, a new sign-up with the same address replaces the account.
- A device clock that is wrong by less than 30 days in the past is believed, because it looks like a saved-up reading.
- Readings measured more than 2 minutes before they arrive are kept for History and the charts, but raise no alerts.
