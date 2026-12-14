# Project Architecture & Feature Status

## Technology Stack
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Recharts, Vite PWA (`vite-plugin-pwa`).
- **Backend**: Express + TypeScript (`server.ts`), Drizzle ORM, PostgreSQL (`pg`).
- **Authentication**: Firebase Authentication (`signInWithPopup`) verified on every API route via `firebase-admin`.
- **Offline Persistence**: IndexedDB (`src/lib/offlineDb.ts`) + Workbox Service Worker.

## Completed Modules
1. **Multi-Tenant Platform & Subscriptions**: School registration, active/suspended lifecycle, configurable subscription plans, Super Admin audited support access (`SUPER_ADMIN_SUPPORT_ACCESS`).
2. **School Dashboard**: Live PostgreSQL KPIs and Recharts graphs with date, academic session, and class filters.
3. **Admissions & Students**: Bangla/English registration, unique ID generation, guardian consent capture, guardian linking, profile modal, CSV export, and session promotion.
4. **Attendance & Offline Sync**: Daily and period-wise roll call, IndexedDB offline queuing, conflict-safe upserts, and sync logs.
5. **Examinations & Results**: NCTB grading scales, fourth-subject bonus, merit ranking, Kindergarten 5-skill evaluations, approval/publish/lock workflow, printable mark sheets.
6. **Fees & Accounting**: Class-wise/individual invoices, waivers, cash & manual bKash TrxID verification, printable receipts, expense ledger.
7. **Routine & Homework**: Conflict-checked timetable builder and homework assignments.
8. **Notices & Documents**: Bilingual notices, SMS segment/cost estimator, printable ID cards/admit cards/certificates.
9. **Staff, Payroll & Kindergarten Safety**: Staff directory, monthly salary sheets, RBAC user role assignment, authorized pickups, check-out logs, and daily diaries.

## Pending External Integrations (Safe Testing Mode)
- Live Bangladesh SMS Gateway dispatch (`SMS_PROVIDER_API_KEY`).
- Live bKash Tokenized Checkout API (`BKASH_APP_KEY`, `BKASH_APP_SECRET`).
- Scheduled Web Push VAPID server keys for background push notifications.
