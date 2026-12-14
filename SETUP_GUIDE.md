# Setup, Deployment & Testing Guide

## Setup (`SETUP_GUIDE.md` summary)
1. Install dependencies: `npm install`
2. Provision PostgreSQL & Firebase Auth (`firebase-applet-config.json` and `SQL_*` environment variables).
3. Push schema: `npx drizzle-kit push --config=src/db/drizzle.config.ts --force`
4. Start dev server on port 3000: `npm run dev`

## Deployment (`DEPLOYMENT_GUIDE.md` summary)
1. Build frontend bundle: `npm run build`
2. Start production Node server: `npm run start` (`tsx server.ts` serving `/api/*` and `dist/`).
3. Configure `SMS_PROVIDER_API_KEY` and `BKASH_APP_KEY` in production Secrets before enabling live gateways.

## Testing (`TESTING_GUIDE.md` summary)
- Run automated grading, 4th-subject bonus, and Bangla SMS estimation unit tests:
  ```bash
  npx tsx --test tests/core.test.ts
  ```
- Verify role permissions, tenant isolation, and offline attendance sync in browser DevTools (`Offline` network mode).
