import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// ============================================================================
// 1. PLATFORM, SUBSCRIPTIONS & MULTI-TENANCY
// ============================================================================

export const subscriptionPlans = pgTable('subscription_plans', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(), // 'basic' | 'standard' | 'premium'
  name: text('name').notNull(),
  nameBn: text('name_bn').notNull(),
  priceBdt: integer('price_bdt').notNull().default(0),
  billingCycle: text('billing_cycle').notNull().default('monthly'), // 'monthly' | 'annual'
  studentLimit: integer('student_limit').notNull().default(300),
  featuresJson: jsonb('features_json').$type<string[]>().notNull().default([]),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const schools = pgTable('schools', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  nameBn: text('name_bn').notNull().default(''),
  schoolType: text('school_type').notNull().default('combined'), // 'kindergarten' | 'high_school' | 'combined'
  eiin: text('eiin').notNull().default(''),
  address: text('address').notNull().default(''),
  phone: text('phone').notNull().default(''),
  email: text('email').notNull().default(''),
  logoUrl: text('logo_url').notNull().default(''),
  status: text('status').notNull().default('active'), // 'active' | 'suspended' | 'inactive'
  subscriptionPlanId: integer('subscription_plan_id').references(() => subscriptionPlans.id),
  subscriptionStatus: text('subscription_status').notNull().default('active'),
  studentLimit: integer('student_limit').notNull().default(500),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    planId: integer('plan_id')
      .references(() => subscriptionPlans.id)
      .notNull(),
    status: text('status').notNull().default('active'), // 'active' | 'suspended' | 'expired'
    startDate: text('start_date').notNull(),
    endDate: text('end_date').notNull(),
    amountBdt: integer('amount_bdt').notNull().default(0),
    paymentStatus: text('payment_status').notNull().default('paid'), // 'paid' | 'pending' | 'overdue'
    paymentReference: text('payment_reference').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_subscriptions_school').on(table.schoolId)],
);

export const schoolSettings = pgTable('school_settings', {
  id: serial('id').primaryKey(),
  schoolId: integer('school_id')
    .references(() => schools.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  currency: text('currency').notNull().default('BDT'),
  timezone: text('timezone').notNull().default('Asia/Dhaka'),
  defaultLanguage: text('default_language').notNull().default('en'),
  smsProvider: text('sms_provider').notNull().default('none'),
  smsEnabled: boolean('sms_enabled').notNull().default(false),
  smsCostPerSegmentBdt: numeric('sms_cost_per_segment_bdt', { precision: 6, scale: 2 })
    .notNull()
    .default('0.35'),
  paymentGateway: text('payment_gateway').notNull().default('manual_bkash_cash'),
  enableKindergartenNumericMarks: boolean('enable_kindergarten_numeric_marks').notNull().default(false),
  principalSignatureLabel: text('principal_signature_label').notNull().default('Principal / Head Teacher'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ============================================================================
// 2. USERS & ROLE-BASED ACCESS CONTROL (RBAC)
// ============================================================================

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  phone: text('phone').notNull().default(''),
  avatarUrl: text('avatar_url').notNull().default(''),
  isSuperAdmin: boolean('is_super_admin').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userRoles = pgTable(
  'user_roles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    email: text('email').notNull(), // Allows pre-assigning roles before first Google sign-in
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull(), // 'principal' | 'office_admin' | 'accountant' | 'teacher' | 'guardian' | 'student'
    assignedClassIdsJson: jsonb('assigned_class_ids_json').$type<number[]>().notNull().default([]),
    assignedSubjectIdsJson: jsonb('assigned_subject_ids_json').$type<number[]>().notNull().default([]),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_user_roles_school').on(table.schoolId),
    index('idx_user_roles_email').on(table.email),
    uniqueIndex('uq_user_roles_email_school_role').on(table.email, table.schoolId, table.role),
  ],
);

// ============================================================================
// 3. ACADEMIC STRUCTURE (SESSIONS, SHIFTS, CLASSES, SECTIONS, SUBJECTS)
// ============================================================================

export const academicSessions = pgTable(
  'academic_sessions',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(), // e.g., '2026'
    startDate: text('start_date').notNull(),
    endDate: text('end_date').notNull(),
    isCurrent: boolean('is_current').notNull().default(false),
  },
  (table) => [index('idx_sessions_school').on(table.schoolId)],
);

export const shifts = pgTable(
  'shifts',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(), // 'Morning' | 'Day'
    nameBn: text('name_bn').notNull().default(''),
    startTime: text('start_time').notNull().default('08:00'),
    endTime: text('end_time').notNull().default('12:30'),
  },
  (table) => [index('idx_shifts_school').on(table.schoolId)],
);

export const classes = pgTable(
  'classes',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(), // Play Group, Nursery, KG, Class 1..10
    nameBn: text('name_bn').notNull().default(''),
    levelOrder: integer('level_order').notNull().default(1),
    category: text('category').notNull().default('kindergarten'), // 'kindergarten' | 'high_school'
    hasGroups: boolean('has_groups').notNull().default(false), // true for Class 9-10
  },
  (table) => [index('idx_classes_school').on(table.schoolId)],
);

export const staff = pgTable(
  'staff',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id),
    staffCode: text('staff_code').notNull(),
    nameEn: text('name_en').notNull(),
    nameBn: text('name_bn').notNull().default(''),
    roleType: text('role_type').notNull().default('teacher'), // 'teacher' | 'employee'
    designation: text('designation').notNull().default('Assistant Teacher'),
    joiningDate: text('joining_date').notNull(),
    phone: text('phone').notNull().default(''),
    email: text('email').notNull().default(''),
    baseSalary: integer('base_salary').notNull().default(15000),
    status: text('status').notNull().default('active'), // 'active' | 'on_leave' | 'inactive'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_staff_school').on(table.schoolId)],
);

export const sections = pgTable(
  'sections',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    classId: integer('class_id')
      .references(() => classes.id, { onDelete: 'cascade' })
      .notNull(),
    shiftId: integer('shift_id').references(() => shifts.id),
    name: text('name').notNull(), // 'A', 'B', 'Rose', 'Padma'
    capacity: integer('capacity').notNull().default(40),
    classTeacherStaffId: integer('class_teacher_staff_id').references(() => staff.id),
    roomNumber: text('room_number').notNull().default('101'),
  },
  (table) => [index('idx_sections_school').on(table.schoolId)],
);

export const subjects = pgTable(
  'subjects',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    classId: integer('class_id')
      .references(() => classes.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    nameBn: text('name_bn').notNull().default(''),
    code: text('code').notNull().default('101'),
    groupName: text('group_name').notNull().default('general'), // 'general' | 'science' | 'business_studies' | 'humanities'
    subjectType: text('subject_type').notNull().default('compulsory'), // 'compulsory' | 'optional' | 'fourth'
    fullMarks: integer('full_marks').notNull().default(100),
    passMarks: integer('pass_marks').notNull().default(33),
  },
  (table) => [index('idx_subjects_school').on(table.schoolId)],
);

export const teacherAssignments = pgTable(
  'teacher_assignments',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    staffId: integer('staff_id')
      .references(() => staff.id, { onDelete: 'cascade' })
      .notNull(),
    sessionId: integer('session_id').references(() => academicSessions.id),
    classId: integer('class_id')
      .references(() => classes.id, { onDelete: 'cascade' })
      .notNull(),
    sectionId: integer('section_id').references(() => sections.id),
    subjectId: integer('subject_id').references(() => subjects.id),
  },
  (table) => [index('idx_teacher_assignments_school').on(table.schoolId)],
);

// ============================================================================
// 4. STUDENTS, GUARDIANS & ENROLLMENTS
// ============================================================================

export const students = pgTable(
  'students',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    studentCode: text('student_code').notNull(),
    nameEn: text('name_en').notNull(),
    nameBn: text('name_bn').notNull().default(''),
    dob: text('dob').notNull(),
    gender: text('gender').notNull(), // 'male' | 'female' | 'other'
    bloodGroup: text('blood_group').notNull().default(''),
    photoUrl: text('photo_url').notNull().default(''),
    presentAddress: text('present_address').notNull().default(''),
    permanentAddress: text('permanent_address').notNull().default(''),
    previousSchool: text('previous_school').notNull().default(''),
    admissionDate: text('admission_date').notNull().default(''),
    fatherName: text('father_name').notNull().default(''),
    fatherPhone: text('father_phone').notNull().default(''),
    fatherOccupation: text('father_occupation').notNull().default(''),
    motherName: text('mother_name').notNull().default(''),
    motherPhone: text('mother_phone').notNull().default(''),
    motherOccupation: text('mother_occupation').notNull().default(''),
    emergencyContact: text('emergency_contact').notNull().default(''),
    medicalNotes: text('medical_notes').notNull().default(''),
    specialInstructions: text('special_instructions').notNull().default(''),
    guardianConsent: boolean('guardian_consent').notNull().default(true),
    consentTimestamp: timestamp('consent_timestamp').defaultNow(),
    userId: integer('user_id').references(() => users.id), // For High School student login
    status: text('status').notNull().default('active'), // 'pending' | 'active' | 'archived' | 'transferred'
    updatedByUserId: integer('updated_by_user_id').references(() => users.id),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_students_school').on(table.schoolId),
    uniqueIndex('uq_students_school_code').on(table.schoolId, table.studentCode),
  ],
);

export const guardians = pgTable(
  'guardians',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id),
    nameEn: text('name_en').notNull(),
    nameBn: text('name_bn').notNull().default(''),
    phone: text('phone').notNull(),
    email: text('email').notNull().default(''),
    nid: text('nid').notNull().default(''),
    occupation: text('occupation').notNull().default(''),
    address: text('address').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_guardians_school').on(table.schoolId)],
);

export const studentGuardians = pgTable(
  'student_guardians',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    guardianId: integer('guardian_id')
      .references(() => guardians.id, { onDelete: 'cascade' })
      .notNull(),
    relationship: text('relationship').notNull().default('Father'),
    isPrimary: boolean('is_primary').notNull().default(true),
    isEmergency: boolean('is_emergency').notNull().default(true),
  },
  (table) => [
    index('idx_student_guardians_school').on(table.schoolId),
    uniqueIndex('uq_student_guardian_link').on(table.studentId, table.guardianId),
  ],
);

export const enrollments = pgTable(
  'enrollments',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    sessionId: integer('session_id')
      .references(() => academicSessions.id)
      .notNull(),
    classId: integer('class_id')
      .references(() => classes.id)
      .notNull(),
    sectionId: integer('section_id').references(() => sections.id),
    shiftId: integer('shift_id').references(() => shifts.id),
    academicGroup: text('academic_group').notNull().default('general'), // 'general' | 'science' | 'business_studies' | 'humanities'
    rollNumber: integer('roll_number').notNull().default(1),
    status: text('status').notNull().default('active'), // 'active' | 'promoted' | 'transferred'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_enrollments_school').on(table.schoolId),
    index('idx_enrollments_student').on(table.studentId),
  ],
);

export interface StudentFieldChangeEntry {
  field: string;
  label: string;
  oldValue: string;
  newValue: string;
}

export const studentUpdateHistory = pgTable(
  'student_update_history',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    modifiedByUserId: integer('modified_by_user_id').references(() => users.id),
    modifiedByName: text('modified_by_name').notNull().default(''),
    modifiedByEmail: text('modified_by_email').notNull().default(''),
    modifiedByRole: text('modified_by_role').notNull().default(''),
    changesJson: jsonb('changes_json').$type<StudentFieldChangeEntry[]>().notNull().default([]),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_student_update_history_school').on(table.schoolId),
    index('idx_student_update_history_student').on(table.studentId),
  ],
);

// ============================================================================
// 5. ATTENDANCE & OFFLINE SYNC
// ============================================================================

export const attendance = pgTable(
  'attendance',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    sessionId: integer('session_id').references(() => academicSessions.id),
    classId: integer('class_id')
      .references(() => classes.id)
      .notNull(),
    sectionId: integer('section_id').references(() => sections.id),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    date: text('date').notNull(), // YYYY-MM-DD in Asia/Dhaka
    period: text('period').notNull().default('daily'), // 'daily' or '1'..'8' for High School period-wise
    status: text('status').notNull().default('present'), // 'present' | 'absent' | 'late' | 'leave'
    clientRecordId: text('client_record_id').notNull().default(''),
    notes: text('notes').notNull().default(''),
    markedByUserId: integer('marked_by_user_id').references(() => users.id),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_attendance_school_date').on(table.schoolId, table.date),
    uniqueIndex('uq_attendance_student_date_period').on(
      table.schoolId,
      table.studentId,
      table.date,
      table.period,
    ),
  ],
);

export const attendanceSyncLogs = pgTable(
  'attendance_sync_logs',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id),
    syncedCount: integer('synced_count').notNull().default(0),
    conflictCount: integer('conflict_count').notNull().default(0),
    deviceInfo: text('device_info').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_att_sync_school').on(table.schoolId)],
);

// ============================================================================
// 6. EXAMINATIONS, NCTB GRADING & KINDERGARTEN SKILL REPORTS
// ============================================================================

export interface GradingRuleEntry {
  minMarks: number;
  maxMarks: number;
  grade: string;
  gpa: number;
}

export const gradingScales = pgTable(
  'grading_scales',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    rulesJson: jsonb('rules_json').$type<GradingRuleEntry[]>().notNull(),
    fourthSubjectThreshold: numeric('fourth_subject_threshold', { precision: 4, scale: 2 })
      .notNull()
      .default('2.00'),
    isDefault: boolean('is_default').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_grading_scales_school').on(table.schoolId)],
);

export const examinations = pgTable(
  'examinations',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    sessionId: integer('session_id')
      .references(() => academicSessions.id)
      .notNull(),
    name: text('name').notNull(),
    nameBn: text('name_bn').notNull().default(''),
    examType: text('exam_type').notNull().default('half_yearly'), // 'class_test' | 'assessment' | 'half_yearly' | 'annual' | 'test_exam'
    startDate: text('start_date').notNull(),
    endDate: text('end_date').notNull(),
    gradingScaleId: integer('grading_scale_id').references(() => gradingScales.id),
    isApproved: boolean('is_approved').notNull().default(false),
    isPublished: boolean('is_published').notNull().default(false),
    isLocked: boolean('is_locked').notNull().default(false),
    approvedByUserId: integer('approved_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_examinations_school').on(table.schoolId)],
);

export const examinationSubjects = pgTable(
  'examination_subjects',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    examinationId: integer('examination_id')
      .references(() => examinations.id, { onDelete: 'cascade' })
      .notNull(),
    classId: integer('class_id')
      .references(() => classes.id)
      .notNull(),
    subjectId: integer('subject_id')
      .references(() => subjects.id)
      .notNull(),
    fullMarks: integer('full_marks').notNull().default(100),
    passMarks: integer('pass_marks').notNull().default(33),
    writtenFull: integer('written_full').notNull().default(70),
    mcqFull: integer('mcq_full').notNull().default(30),
    practicalFull: integer('practical_full').notNull().default(0),
    examDate: text('exam_date').notNull().default(''),
    startTime: text('start_time').notNull().default('10:00'),
    roomNumber: text('room_number').notNull().default(''),
  },
  (table) => [index('idx_exam_subjects_school').on(table.schoolId)],
);

export const marks = pgTable(
  'marks',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    examinationId: integer('examination_id')
      .references(() => examinations.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    subjectId: integer('subject_id')
      .references(() => subjects.id, { onDelete: 'cascade' })
      .notNull(),
    writtenMarks: numeric('written_marks', { precision: 5, scale: 2 }).notNull().default('0'),
    mcqMarks: numeric('mcq_marks', { precision: 5, scale: 2 }).notNull().default('0'),
    practicalMarks: numeric('practical_marks', { precision: 5, scale: 2 }).notNull().default('0'),
    totalMarks: numeric('total_marks', { precision: 6, scale: 2 }).notNull().default('0'),
    letterGrade: text('letter_grade').notNull().default('F'),
    gpa: numeric('gpa', { precision: 4, scale: 2 }).notNull().default('0.00'),
    isFourthSubject: boolean('is_fourth_subject').notNull().default(false),
    enteredByUserId: integer('entered_by_user_id').references(() => users.id),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_marks_school_exam').on(table.schoolId, table.examinationId),
    uniqueIndex('uq_marks_exam_student_subject').on(
      table.examinationId,
      table.studentId,
      table.subjectId,
    ),
  ],
);

export const kindergartenAssessments = pgTable(
  'kindergarten_assessments',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    examinationId: integer('examination_id')
      .references(() => examinations.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    languageSkill: text('language_skill').notNull().default('Developing'), // 'Excellent' | 'Good' | 'Developing' | 'Needs Support'
    numbersSkill: text('numbers_skill').notNull().default('Developing'),
    behaviourSkill: text('behaviour_skill').notNull().default('Good'),
    motorSkill: text('motor_skill').notNull().default('Good'),
    creativitySkill: text('creativity_skill').notNull().default('Good'),
    teacherComment: text('teacher_comment').notNull().default(''),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_kg_assessment_exam_student').on(table.examinationId, table.studentId),
  ],
);

// ============================================================================
// 7. FEES, INVOICES, PAYMENTS (CASH / BKASH) & EXPENSES
// ============================================================================

export const feeTypes = pgTable(
  'fee_types',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    nameBn: text('name_bn').notNull().default(''),
    category: text('category').notNull().default('tuition'), // 'tuition' | 'admission' | 'exam' | 'session' | 'registration' | 'transport' | 'other'
    defaultAmount: integer('default_amount').notNull().default(1500),
    isRecurring: boolean('is_recurring').notNull().default(true),
  },
  (table) => [index('idx_fee_types_school').on(table.schoolId)],
);

export const invoices = pgTable(
  'invoices',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    invoiceNumber: text('invoice_number').notNull(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    sessionId: integer('session_id').references(() => academicSessions.id),
    monthLabel: text('month_label').notNull(), // e.g., 'December 2026'
    dueDate: text('due_date').notNull(),
    subtotal: integer('subtotal').notNull().default(0),
    discountAmount: integer('discount_amount').notNull().default(0),
    waiverAmount: integer('waiver_amount').notNull().default(0),
    lateFine: integer('late_fine').notNull().default(0),
    totalAmount: integer('total_amount').notNull().default(0),
    paidAmount: integer('paid_amount').notNull().default(0),
    status: text('status').notNull().default('unpaid'), // 'unpaid' | 'partial' | 'paid' | 'overdue'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_invoices_school').on(table.schoolId),
    uniqueIndex('uq_invoice_number_school').on(table.schoolId, table.invoiceNumber),
  ],
);

export const invoiceItems = pgTable(
  'invoice_items',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    invoiceId: integer('invoice_id')
      .references(() => invoices.id, { onDelete: 'cascade' })
      .notNull(),
    feeTypeId: integer('fee_type_id').references(() => feeTypes.id),
    description: text('description').notNull(),
    amount: integer('amount').notNull().default(0),
  },
  (table) => [index('idx_invoice_items_invoice').on(table.invoiceId)],
);

export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    invoiceId: integer('invoice_id')
      .references(() => invoices.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    receiptNumber: text('receipt_number').notNull(),
    amount: integer('amount').notNull(),
    method: text('method').notNull().default('cash'), // 'cash' | 'bkash_manual' | 'nagad_manual' | 'bank' | 'gateway'
    transactionRef: text('transaction_ref').notNull().default(''),
    verificationStatus: text('verification_status').notNull().default('verified'), // 'pending' | 'verified' | 'rejected'
    collectedByUserId: integer('collected_by_user_id').references(() => users.id),
    verifiedByUserId: integer('verified_by_user_id').references(() => users.id),
    notes: text('notes').notNull().default(''),
    paidAt: timestamp('paid_at').defaultNow().notNull(),
  },
  (table) => [index('idx_payments_school').on(table.schoolId)],
);

export const expenses = pgTable(
  'expenses',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    category: text('category').notNull().default('utilities'), // 'salary' | 'utilities' | 'maintenance' | 'stationery' | 'events' | 'other'
    amount: integer('amount').notNull(),
    expenseDate: text('expense_date').notNull(),
    notes: text('notes').notNull().default(''),
    recordedByUserId: integer('recorded_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_expenses_school').on(table.schoolId)],
);

// ============================================================================
// 8. STAFF ATTENDANCE & PAYROLL
// ============================================================================

export const staffAttendance = pgTable(
  'staff_attendance',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    staffId: integer('staff_id')
      .references(() => staff.id, { onDelete: 'cascade' })
      .notNull(),
    date: text('date').notNull(),
    status: text('status').notNull().default('present'), // 'present' | 'absent' | 'late' | 'leave'
    notes: text('notes').notNull().default(''),
  },
  (table) => [
    uniqueIndex('uq_staff_att_date').on(table.schoolId, table.staffId, table.date),
  ],
);

export const payrollRecords = pgTable(
  'payroll_records',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    staffId: integer('staff_id')
      .references(() => staff.id, { onDelete: 'cascade' })
      .notNull(),
    monthLabel: text('month_label').notNull(),
    baseSalary: integer('base_salary').notNull(),
    bonus: integer('bonus').notNull().default(0),
    deduction: integer('deduction').notNull().default(0),
    netSalary: integer('net_salary').notNull(),
    paymentStatus: text('payment_status').notNull().default('pending'), // 'pending' | 'paid'
    paidAt: text('paid_at').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_payroll_school').on(table.schoolId)],
);

// ============================================================================
// 9. ROUTINES, HOMEWORK, NOTICES, DOCUMENTS & KINDERGARTEN SAFETY
// ============================================================================

export const routines = pgTable(
  'routines',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    sessionId: integer('session_id').references(() => academicSessions.id),
    classId: integer('class_id')
      .references(() => classes.id, { onDelete: 'cascade' })
      .notNull(),
    sectionId: integer('section_id').references(() => sections.id),
    dayOfWeek: text('day_of_week').notNull(), // 'Sunday' | 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday'
    periodNumber: integer('period_number').notNull(),
    startTime: text('start_time').notNull(),
    endTime: text('end_time').notNull(),
    subjectId: integer('subject_id').references(() => subjects.id),
    teacherStaffId: integer('teacher_staff_id').references(() => staff.id),
    substituteStaffId: integer('substitute_staff_id').references(() => staff.id),
    roomNumber: text('room_number').notNull().default('101'),
    isBreak: boolean('is_break').notNull().default(false),
  },
  (table) => [index('idx_routines_school').on(table.schoolId)],
);

export const homework = pgTable(
  'homework',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    classId: integer('class_id')
      .references(() => classes.id)
      .notNull(),
    sectionId: integer('section_id').references(() => sections.id),
    subjectId: integer('subject_id').references(() => subjects.id),
    teacherUserId: integer('teacher_user_id').references(() => users.id),
    title: text('title').notNull(),
    description: text('description').notNull(),
    deadline: text('deadline').notNull(),
    attachmentName: text('attachment_name').notNull().default(''),
    attachmentUrl: text('attachment_url').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_homework_school').on(table.schoolId)],
);

export const notices = pgTable(
  'notices',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    titleBn: text('title_bn').notNull().default(''),
    body: text('body').notNull(),
    bodyBn: text('body_bn').notNull().default(''),
    category: text('category').notNull().default('general'), // 'general' | 'exam' | 'holiday' | 'emergency' | 'homework' | 'fee'
    targetRole: text('target_role').notNull().default('all'), // 'all' | 'guardian' | 'teacher' | 'student'
    targetClassId: integer('target_class_id').references(() => classes.id),
    isEmergency: boolean('is_emergency').notNull().default(false),
    smsEstimatedCostBdt: numeric('sms_estimated_cost_bdt', { precision: 8, scale: 2 })
      .notNull()
      .default('0.00'),
    smsRecipientCount: integer('sms_recipient_count').notNull().default(0),
    publishedByUserId: integer('published_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_notices_school').on(table.schoolId)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    message: text('message').notNull(),
    channel: text('channel').notNull().default('in_app'), // 'in_app' | 'sms_preview' | 'push'
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_notifications_school').on(table.schoolId)],
);

export const documents = pgTable(
  'documents',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id').references(() => students.id, { onDelete: 'cascade' }),
    staffId: integer('staff_id').references(() => staff.id, { onDelete: 'cascade' }),
    docType: text('doc_type').notNull(), // 'student_id' | 'teacher_id' | 'admit_card' | 'testimonial' | 'transfer_certificate' | 'seat_plan'
    serialNumber: text('serial_number').notNull(),
    issuedAt: timestamp('issued_at').defaultNow().notNull(),
    payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().notNull().default({}),
  },
  (table) => [index('idx_documents_school').on(table.schoolId)],
);

export const authorizedPickups = pgTable(
  'authorized_pickups',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    relationship: text('relationship').notNull(),
    phone: text('phone').notNull(),
    nidLast4: text('nid_last4').notNull().default(''),
    isAuthorized: boolean('is_authorized').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_pickups_school').on(table.schoolId)],
);

export const pickupLogs = pgTable(
  'pickup_logs',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    pickupPersonId: integer('pickup_person_id').references(() => authorizedPickups.id),
    pickupPersonName: text('pickup_person_name').notNull(),
    actionType: text('action_type').notNull().default('check_out'), // 'check_out' | 'check_in'
    verifiedByStaffName: text('verified_by_staff_name').notNull(),
    notes: text('notes').notNull().default(''),
    loggedAt: timestamp('logged_at').defaultNow().notNull(),
  },
  (table) => [index('idx_pickup_logs_school').on(table.schoolId)],
);

export const dailyDiaries = pgTable(
  'daily_diaries',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id')
      .references(() => schools.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    classId: integer('class_id').references(() => classes.id),
    diaryDate: text('diary_date').notNull(),
    activities: text('activities').notNull(),
    mealNotes: text('meal_notes').notNull().default(''),
    napNotes: text('nap_notes').notNull().default(''),
    teacherComments: text('teacher_comments').notNull().default(''),
    photoCaption: text('photo_caption').notNull().default(''),
    createdByUserId: integer('created_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_diaries_school').on(table.schoolId)],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    schoolId: integer('school_id').references(() => schools.id, { onDelete: 'set null' }),
    actorUserId: integer('actor_user_id').references(() => users.id),
    actorEmail: text('actor_email').notNull(),
    action: text('action').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id').notNull().default(''),
    reason: text('reason').notNull().default(''),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_audit_logs_school').on(table.schoolId)],
);
