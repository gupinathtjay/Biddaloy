# Deployment Guide

1. Set runtime environment variables (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `NODE_ENV=production`).
2. Run `npm run build` to compile the React + Vite PWA bundle into `dist/`.
3. Start the Express server on port `3000` using `npm run start`.
4. Verify `/api/health` returns `{"ok":true,"timezone":"Asia/Dhaka"}`.
5. Configure daily automated Cloud SQL backups and test point-in-time recovery prior to onboarding live student records.
