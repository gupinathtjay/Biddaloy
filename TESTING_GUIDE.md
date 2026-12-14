# Testing Guide

## Automated Unit Tests
Run the core academic and billing logic test suite:
```bash
npx tsx --test tests/core.test.ts
```

## End-to-End Verification Checklist
1. **School Registration & Bootstrap**: Sign in via Google, create a Kindergarten and High School from Super Admin Console, and confirm default classes (`Play Group`–`Class 5`, `Class 6`–`Class 10`) are created in PostgreSQL.
2. **Super Admin Audit Gate**: Attempt to view a school as Super Admin; verify `SUPER_ADMIN_SUPPORT_ACCESS` requires a reason >= 10 characters and writes an `audit_logs` row.
3. **Offline Attendance Sync**: Open Attendance, switch browser Network to `Offline`, submit attendance, confirm IndexedDB queued count increments, restore network, and verify automatic sync.
4. **NCTB 4th Subject Bonus**: Enter Class 9 Science marks including Higher Mathematics (`fourth`) > 2.00 GPA; confirm tabulation calculates bonus accurately and ranks merit list.
5. **Manual bKash Verification**: Record a manual bKash payment with `TrxID`; verify status starts as `pending` and updates invoice balance only after Accountant verification.
6. **Routine Conflict Detection**: Attempt to schedule the same teacher or room at the same day & period; confirm HTTP `409 Conflict`.
