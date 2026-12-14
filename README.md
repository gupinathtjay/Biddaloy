# Biddaloy — Bangladesh School Management Platform

Biddaloy is a multi-tenant, bilingual (Bangla & English) Progressive Web App (PWA) built for Kindergarten (Play Group – Class 5) and High School (Class 6 – Class 10) institutions in Bangladesh.

## Key Capabilities
- **Unified Multi-Tenant Platform**: Single application supporting Kindergarten, High School, and Combined institutions with strict `school_id` data isolation.
- **Role-Based Access Control (RBAC)**: Dedicated workspaces for Super Admin, Principal, Office Admin, Accountant, Teacher, Guardian, and High School Student.
- **Offline-First Attendance**: IndexedDB queue caches student rosters and stores attendance locally when offline, syncing conflict-safely when internet returns.
- **NCTB Examinations & GPA**: Configurable Bangladesh grading rules, fourth-subject GPA bonus calculation, merit lists, Kindergarten 5-skill evaluations, and printable A4 mark sheets.
- **Fees & Accounting (৳ BDT)**: Monthly/bulk invoices, waivers, Cash & manual bKash (`TrxID`) verification workflow, printable receipts, and school expenses.
- **Routine Conflict Detection**: Prevents double-booking teachers, class sections, and rooms.
- **Kindergarten Child Safety**: Authorized pickup registry, check-out verification logs, and daily meal/nap/activity diaries.
- **Bilingual Bangla & English + PWA**: `Asia/Dhaka` timezone, `৳` currency formatting, Bangla Noto Sans Bengali typography, installable manifest, and service worker.

## External Integrations Status
- **Cloud SQL PostgreSQL & Firebase Auth**: Configured and live.
- **Bulk SMS & Online Payment Gateway**: Structural settings and pre-send cost estimation are built in safe testing mode; live SMS dispatch and bKash Merchant Checkout require configuring `SMS_PROVIDER_API_KEY`, `BKASH_APP_KEY`, and `BKASH_APP_SECRET`.
