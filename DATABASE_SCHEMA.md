# Database Schema & Tenant Isolation (`src/db/schema.ts`)

All 40 tables live in PostgreSQL (`public` schema) managed by Drizzle ORM (`src/db/drizzle.config.ts`). Every school-owned table carries a non-null `school_id` foreign key referencing `schools(id)`.

## Core Table Groups
1. **Platform & Tenancy**: `subscription_plans`, `schools`, `subscriptions`, `school_settings`, `users`, `user_roles`, `audit_logs`.
2. **Academic Structure**: `academic_sessions`, `shifts`, `classes`, `sections`, `subjects`, `staff`, `teacher_assignments`.
3. **Students & Guardians**: `students`, `guardians`, `student_guardians`, `enrollments`.
4. **Attendance**: `attendance` (unique index on `(school_id, student_id, date, period)`), `attendance_sync_logs`.
5. **Examinations**: `grading_scales`, `examinations`, `examination_subjects`, `marks`, `kindergarten_assessments`.
6. **Finance & HR**: `fee_types`, `invoices`, `invoice_items`, `payments`, `expenses`, `staff_attendance`, `payroll_records`.
7. **Operations & Safety**: `routines`, `homework`, `notices`, `notifications`, `documents`, `authorized_pickups`, `pickup_logs`, `daily_diaries`.

## PostgreSQL Row-Level Security (RLS) Policy Reference
Express enforces `requireSchoolAccess` on every API query. For direct SQL connections, apply the following RLS policy pattern on school-owned tables:

```sql
ALTER TABLE students ENABLE ROW LEVEL SECURITY;
CREATE POLICY school_isolation_students ON students
  USING (school_id = current_setting('app.current_school_id', true)::integer);
```
