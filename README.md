# His Plan — Faith & Found (hosted app)

The standalone, deployable version of **His Plan — Faith & Found**, the Christian
dating community founded by Jaime & Vie. Tagline: *Trust His plan.* (Jeremiah 29:11)

This is the "proper app" for **faithandfound.org**: unlike the Muse version, the
founders' story here tells the full story, including that Jaime & Vie met online —
"it's who we are."

## What it does

- Fully bilingual **English / Spanish** — EN/ES toggle everywhere; Spanish devices
  start in Spanish; the choice is remembered on the device.
- Welcome page: founders' story (Jaime & Vie, full version), "Why online?",
  "How it works" (3 steps), "Meeting with care" safety points, and a Premium
  section (free to join; Premium comes with the full launch — informational only,
  no prices, no payments).
- Real accounts: email + password sign-up (passwords hashed with scrypt), session
  cookies, sign in / sign out.
- Profiles lead with **My relationship with Christ** and **My identity in Christ**,
  then My devotions, home church, faith journey, About me, values, I'm looking for,
  favourite verse, and languages. (There is no "denomination" field.)
- Discover in card or list view, Like / Pass, "Already likes you" badges, mutual
  matches, messaging between matches only, blocking (removes the match and the
  conversation), edit / delete your own profile.
- Ships with the same 8 founding members (Amara, Daniel, Grace, Samuel, Hannah,
  Joseph, Ruth, Peter) seeded on first start. Amara, Daniel and Grace "already
  like" each new joiner, as in the original app, so a new member can match and
  chat straight away.
- Colours: dusty rose `#b37e88`, blush-cream background `#fcf7f3`, muted gold
  `#ac8e61`, warm brown-plum text `#493532`.

## Tech

- Node.js (≥ 22.5) with **zero npm dependencies** — built-in `http`, `crypto`
  (scrypt password hashing, hashed session tokens) and `node:sqlite`.
- Data lives in a single SQLite file. **It must be on persistent storage.**

## Run locally

```bash
node server.js
# → http://localhost:3000
```

No install step. Data is written to `./data/faithandfound.db` by default
(override with `DATABASE_PATH`).

## Deploy

### Option A — Railway (recommended, simplest)

1. Push this folder to a GitHub repo (or use `railway up` from this folder).
2. In Railway: **New Project → Deploy from GitHub repo** (it detects the
   `Dockerfile` automatically). No build/start commands to set.
3. Add a **Volume** to the service, mounted at `/data` — this keeps the
   database across redeploys.
4. Variables (Railway sets `PORT` itself; the Dockerfile already sets
   `DATABASE_PATH=/data/faithandfound.db` and `NODE_ENV=production`).
5. Railway gives you a `*.up.railway.app` URL — open it and check the site loads.

### Option B — Render

1. Push this folder to a GitHub repo.
2. In Render: **New → Web Service**, connect the repo, environment **Docker**.
3. Add a **Persistent Disk** mounted at `/data` (note: persistent disks require
   a paid instance type on Render).
4. Environment variables: `NODE_ENV=production`,
   `DATABASE_PATH=/data/faithandfound.db` (`PORT` is set by Render).
5. Deploy and open the `*.onrender.com` URL to check the site loads.

## Point faithandfound.org at the host (Porkbun DNS)

The domain is registered at **Porkbun** (account `virdube`). Once the host gives
you the live app, connect the domain:

**Railway:** in the service → Settings → Networking → **Custom Domain**, add
`faithandfound.org` and `www.faithandfound.org`. Railway shows the exact DNS
target for each; then in Porkbun (Domain Management → DNS) add:

| Type  | Host  | Value                                        |
|-------|-------|----------------------------------------------|
| CNAME | www   | the target Railway shows (e.g. `xxxx.up.railway.app`) |
| ALIAS | @     | the same Railway target (Porkbun supports ALIAS at the root; Railway will confirm the exact value) |

**Render:** in the service → Settings → **Custom Domains**, add
`faithandfound.org` and `www.faithandfound.org`. Render shows the values; then in
Porkbun DNS add:

| Type  | Host  | Value                                        |
|-------|-------|----------------------------------------------|
| CNAME | www   | your service address (e.g. `his-plan-faith-found.onrender.com`) |
| ALIAS | @     | the same Render address (or use Render's redirect for the root) |

Notes:
- Always copy the **exact** target value the host shows you at setup time — the
  table values above are examples of the shape, not fixed addresses.
- DNS changes can take a few minutes to a few hours to spread. Both hosts issue
  the HTTPS certificate automatically once DNS points at them.
- After it is live, open `https://faithandfound.org`, create a test profile, and
  confirm Discover, a match and a message all work on the real domain.

## Environment variables

| Variable        | Required | Default                    | Notes |
|-----------------|----------|----------------------------|-------|
| `PORT`          | no       | `3000`                     | Set automatically by Railway/Render. |
| `DATABASE_PATH` | on hosts | `./data/faithandfound.db`  | Must point at a persistent volume/disk (e.g. `/data/faithandfound.db`). |
| `NODE_ENV`      | no       | —                          | `production` adds the Secure flag to the session cookie. |

## File layout

```
hosted-app/
├── Dockerfile
├── README.md
├── package.json          # no dependencies; `npm start` runs the server
├── server.js             # HTTP server + JSON API (auth, discover, matches, chat, block)
├── src/
│   ├── db.js             # SQLite schema + profile shaping
│   └── seed-data.js      # the 8 founding members, verbatim profile text
└── public/
    ├── index.html        # page shell
    ├── styles.css        # dusty rose / blush / gold theme
    ├── i18n.js           # all EN + ES copy
    ├── app.js            # single-page app (welcome, join, discover, matches, chat, profile)
    └── assets/
        ├── founders-hero.webp    # anime restaurant picture of Jaime & Vie
        └── founders-story.webp   # anime elevator picture of Jaime & Vie
```

## Safety & care built in

- Members must be 18+ (age checked at sign-up).
- Messaging is only possible between mutual matches.
- Blocking removes the other person from Discover and Matches and deletes the
  conversation, both ways.
- Passwords are never stored in plain text (scrypt + per-user salt); session
  tokens are stored hashed.
