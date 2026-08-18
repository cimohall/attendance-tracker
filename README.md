# Attenly

Shared attendance tracker for a school or college class. Anyone in a group can mark or fix
anyone's attendance — so if you forget, a friend can fill it in — but getting
*into* a group needs the owner's approval.

**Design principle:** a hard shell with a relaxed centre. All the strictness is
at the perimeter (who gets in); inside a group things stay collaborative, with a
safety net rather than restrictions.

---

## Setup

### 1. Supabase project

1. Free account at [supabase.com](https://supabase.com) → **New project**
2. **Project Settings → API** — copy the Project URL, the `anon` key and the
   `service_role` key
3. **SQL Editor** → run each migration in `supabase/migrations/` **in order**
   (`0001` → `0008`). Each one is safe to run more than once.

### 2. 🚨 Email — do not skip this

**Supabase's built-in mailer sends 2 auth emails per hour for the whole
project**, not per user. A class of 60 would exhaust that in minutes, so a
custom SMTP provider is required, not optional.

This project uses **Brevo**, because its free tier sends to any address without
domain verification (300/day). Resend needs a verified — and therefore paid —
domain before it will mail anyone but you.

1. Free account at [brevo.com](https://www.brevo.com)
2. Profile menu → **SMTP & API** → **SMTP** tab → generate an SMTP key.
   The **Login** shown there is *not* your account email — it looks like
   `b5cd25001@smtp-brevo.com`. Use exactly that.
3. **Senders, domains, IPs → Senders** → add and verify the address you will
   send from.
4. **Settings → Security → Authorized IPs** → deactivate blocking for SMTP keys.
   Supabase's outbound IP is not fixed, so an allowlist cannot work here.
5. Supabase → **Project Settings → Authentication → SMTP Settings**:

   | Field | Value |
   |---|---|
   | Host | `smtp-relay.brevo.com` |
   | Port | `587` |
   | Username | the Brevo **Login** from step 2 |
   | Password | the SMTP key |
   | Minimum interval per user | `0` |

6. Supabase → **Authentication → Rate Limits** → raise the email limit to
   ~100/hour. Supabase applies its own 30/hour cap even after custom SMTP.

### 3. Turn the magic link into a 6-digit code

Supabase sends a **link** by default. Two templates matter, because a brand new
address gets "Confirm signup" and an existing one gets "Magic Link":

1. **Authentication → Email Templates** → edit **both** *Confirm sign up* and
   *Magic link or OTP*
2. Replace the whole body with something that prints `{{ .Token }}`:

   ```html
   <h2>Your login code</h2>
   <p style="font-size:32px;font-weight:bold;letter-spacing:8px">{{ .Token }}</p>
   ```

   Putting `{{ .Token }}` inside an `href` still renders a link — it has to be
   plain text.
3. **Authentication → Email** → confirm OTP length is **6**

> `emailRedirectTo` is deliberately not passed anywhere in the code; leaving it
> out is what puts Supabase into OTP mode. See [`app/login/page.tsx`](app/login/page.tsx).

### 4. Run it

```bash
npm install
npm run dev
```

Create `.env.local`:

```
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...     # server only — never NEXT_PUBLIC_
```

---

## Architecture

```
Browser
  ├── READS  ──► Postgres (RLS enforced) ──► Realtime ──► every device
  └── WRITES ──► Next.js API ──► verify JWT → check permission
                              → rate limit → write + audit log
                              → Postgres (service_role)
```

**The client cannot write a single byte.** Every table has a `SELECT` policy and
no `INSERT`/`UPDATE`/`DELETE` policy at all — and in Postgres "no policy" means
deny. Anyone who lifts the anon key and builds their own client still cannot
write. Every write goes through `/api/*`, where identity, permission, rate limit
and audit are all applied.

Verify the secret never reaches the browser:

```bash
npm run build
grep -rl "$SUPABASE_SERVICE_ROLE_KEY" .next/static/   # must be empty
```

> Search for the **whole** key, not a prefix. Both Supabase keys are JWTs for
> the same project, so their first ~60 characters are identical and a prefix
> search matches the anon key that is *supposed* to be there.

### How the percentage works

1. A **school day** is a date with at least one attendance record and no
   `class_days` marker on it
2. **Weekly offs are a rule, not rows** — every Sunday and every second
   Saturday, for all past and future dates, with nothing to maintain
3. **A `class_days` marker outranks everything** — a holiday or exam day leaves
   every student's denominator even if somebody marked attendance on it
4. **Leave never enters the denominator**

```
% = present / (present + absent) × 100
```

Days nobody marked are excluded from the percentage but surfaced in the UI as
"3 days not marked" — hiding them would make the number a quiet lie.

The maths lives in one place, `attendance_summary()`, which both the in-group
view and the cross-group leaderboard call, so the two can never disagree.

---

## Security model

| Layer | What it stops |
|---|---|
| Email OTP login | Made-up identities |
| **Owner approval** | A leaked join code — the code only creates a pending request, and no group data opens until approval |
| RLS, read-only | Non-members reading a group |
| Server-side authorization | Every write, re-checked regardless of what the UI showed |
| Per-student `edit_policy` | Who may change whose attendance |
| Append-only audit log | Erasing history — the table has no UPDATE or DELETE policy |
| Vandalism guard | Bulk sabotage. It counts only *overwrites of other people's already-filled* records, so marking a whole class never trips it |
| CSP with a hashed inline script | Injected scripts. The theme script is hashed rather than allowed via `unsafe-inline` |

Views, not permissive policies, are what expose cross-group data:
`directory_students` lists names, roll numbers and totals and nothing else, so
day-by-day attendance stays inside the group it belongs to.

Optional per group: `allowed_email_domain`, e.g. only `@school.edu.in`.

---

## Roles

| | Mark attendance | Approve joins | Holidays / exams | Read every group's audit |
|---|---|---|---|---|
| Member | ✓ (subject to each student's policy) | | | |
| Group owner | ✓ | ✓ | | |
| App admin | | | ✓ | ✓ |

A group has an owner and members, and nothing in between. The middle rank only
ever existed so holidays and joins were not blocked on one person; holidays
moved above the group entirely, which left it with too little to justify.

Holidays and exams are the one write held above the group. They remove a day
from every student's denominator at once, so leaving them with group owners
would mean anyone who creates a group can inflate their own attendance by
marking a month off. Group owners and admins still see the control, disabled,
with the reason.

Everything else an app admin can do is read-only, and app admins are rows in
`app_admins` — a table with no RLS policies at all, so the client can neither
read who is on it nor add itself. The only way onto the list is an INSERT run
against the database directly.

---

## Deploying (Netlify)

Netlify detects Next.js and installs its runtime automatically, so no plugin
needs configuring. [`netlify.toml`](netlify.toml) only pins the Node version, so
a build cannot pass locally and then fail there over a version difference.

1. **Add new site → Import an existing project** → pick this repo
2. Leave the build command and publish directory as detected
3. **Site configuration → Environment variables** — add all three:

   | Key | Notes |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | public, safe in the browser |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public, safe in the browser |
   | `SUPABASE_SERVICE_ROLE_KEY` | secret — **never** give this a `NEXT_PUBLIC_` prefix |

4. Deploy, then Supabase → **Authentication → URL Configuration** → set
   **Site URL** to the Netlify address

Security headers live in [`next.config.ts`](next.config.ts) and are deliberately
not repeated in `netlify.toml` — two sources for one header is how they drift
apart. On Netlify, headers and redirects run *after* middleware, unlike
standalone Next.js; this app has no middleware, so it makes no difference.

---

## Not built yet

Point-in-time restore — one-tap undo in History covers the common case.

Push reminders were built and then removed: the service worker registered but
never activated, and rather than ship a button that fails, the feature came
out. The offline shell is still there.
