# Setup — running PaisaLog on a new machine

Everything lives in this repo except three machine-local things: the real `.env`
files (secrets), the Postgres data volume, and any logins (GitHub, Expo).

## 1. Prerequisites

| Tool | Why | Install |
|---|---|---|
| Git | clone/pull | git-scm.com |
| Node.js ≥ 20 | backend + mobile | nodejs.org |
| Docker Desktop | Postgres 16 + Redis 7 | docker.com |
| PowerShell 7 (`pwsh`) | E2E smoke suites | `winget install Microsoft.PowerShell` |
| cloudflared *(optional)* | HTTPS tunnel so a phone can reach your PC | `winget install --id Cloudflare.cloudflared` |

## 2. Clone and configure secrets

```bat
git clone https://github.com/2sagarraut2/PaisaLog.git
cd PaisaLog
copy backend\.env.example backend\.env
copy mobile\.env.example mobile\.env
```

Edit `backend\.env`:

- `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` → random long strings:
  `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
- Keep `DATABASE_URL` as-is if you use the shipped `docker-compose.yml`
  (user/pass/db are all `paisalog`).
- Never commit `.env`.

## 3. Start the stack

```bat
docker compose up -d db redis

cd backend
npm ci
npx prisma migrate deploy
npx prisma generate
npm run seed          REM creates demo@paisalog.app / Demo@1234 + starter data
npm run build
node dist\main.js     REM API on :3000, Swagger at /docs

cd ..\mobile
npm ci
npx expo start --web  REM browser preview on :8081
```

Log in with `demo@paisalog.app` / `Demo@1234`.

## 4. Opening it up to your phone (tunnel mode)

A phone can't reach `localhost`. Free quick tunnels work, but **the URL changes
every time you start them** — three things must agree on the current URL:

```bat
REM one terminal per tunnel (http2 is required)
cloudflared tunnel --url http://localhost:8081 --protocol http2   REM app
cloudflared tunnel --url http://localhost:3000 --protocol http2   REM API
```

1. `backend\.env` → `CORS_ORIGINS="exp://*,http://localhost:19006,https://*.trycloudflare.com"` (the API's own CORS check accepts wildcards in this list)
2. Restart the API after editing.
3. Start the app with the **API tunnel URL** baked in:
   `set EXPO_PUBLIC_API_URL=https://<api-tunnel>.trycloudflare.com` before `npx expo start --web`

Open the **app tunnel URL** on the phone. If it ever says "can't reach server",
the quick-tunnel URLs changed — repeat this section.

## 5. Moving real data between machines

This PC (or any running instance):

```bat
docker exec defaultproject-db-1 pg_dump -U paisalog paisalog > paisalog-backup.sql
```
(docker container name may differ — check with `docker ps`; in a fresh clone it's `<folder>-db-1`)

New machine — run `npx prisma migrate deploy` first, then:

```bat
docker exec -i <container>-db-1 psql -U paisalog paisalog < paisalog-backup.sql
```

Skip `npm run seed` when restoring real data.

## 6. Verify the install

```bat
cd backend
npm test                                  REM Jest unit tests
pwsh -File .\smoke-test.ps1               REM E2E suites (run each ≥65s apart —
pwsh -File .\smoke-members.ps1            REM auth throttle is 10 registrations/min)
pwsh -File .\smoke-phase3.ps1
pwsh -File .\smoke-phase4.ps1
pwsh -File .\smoke-phase5.ps1
pwsh -File .\smoke-phase6.ps1
```

All green + `cd ..\mobile && npx tsc --noEmit` clean = healthy.
GitHub Actions runs the same gauntlet on every push.

## 7. Installable builds (optional)

```bat
cd mobile
npx eas-cli login        REM free Expo account
npx eas-cli build --profile preview --platform android
```

`preview` bakes the JS + `EXPO_PUBLIC_API_URL` from `eas.json` into a standalone
APK — update that URL in `eas.json` whenever the API moves, and rebuild.
iOS builds require an Apple ID (and a paid Apple Developer account for
distribution); EAS builds them on cloud Macs.

## Troubleshooting

- **429 from auth endpoints** — you ran smoke scripts too close together; wait 60s.
- **CORS error in browser console** — the origin (tunnel URL) isn't in `CORS_ORIGINS`; add it and restart the API.
- **`expo start` bundle errors after editing native config** — rerun with `--clear`.
- **Metro port busy** — `npx expo start --web --port 8081` after killing the old process.
- **Prisma "P1001: can't reach database"** — Docker isn't up yet; `docker compose up -d db redis`.
