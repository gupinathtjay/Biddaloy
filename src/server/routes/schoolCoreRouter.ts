import { Router } from 'express';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  academicSessions,
  attendance,
  attendanceSyncLogs,
  classes,
  enrollments,
  examinations,
  expenses,
  feeTypes,
  gradingScales,
  guardians,
  homework,
  invoiceItems,
  invoices,
  marks,
  notices,
  notifications,
  payments,
  schools,
  schoolSettings,
  sections,
  shifts,
  staff,
  studentGuardians,
  students,
  subjects,
} from '../../db/schema.ts';
import {
  type AuthRequest,
  requireAuth,
  requireSchoolAccess,
  writeAuditLog,
} from '../../middleware/auth.ts';
import { DEFAULT_NCTB_GRADING_RULES } from '../../lib/grading.ts';

export const schoolCoreRouter = Router();

// Helper: Get Asia/Dhaka YYYY-MM-DD
function getDhakaToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
}

// ============================================================================
// 1. SCHOOL DASHBOARD ANALYTICS (REAL DATABASE QUERIES)
// ============================================================================
schoolCoreRouter.get(
  '/schools/:schoolId/dashboard',
  requireAuth,
  requireSchoolAccess(),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const selectedDate = String(req.query.date || getDhakaToday());
      const sessionId = req.query.sessionId ? Number(req.query.sessionId) : null;
      const classIdFilter = req.query.classId ? Number(req.query.classId) : null;

      const [school] = await db.select().from(schools).where(eq(schools.id, schoolId));
      const [settings] = await db
        .select()
        .from(schoolSettings)
        .where(eq(schoolSettings.schoolId, schoolId));
      const sessionRows = await db
        .select()
        .from(academicSessions)
        .where(eq(academicSessions.schoolId, schoolId));
      const classRows = await db
        .select()
        .from(classes)
        .where(eq(classes.schoolId, schoolId))
        .orderBy(classes.levelOrder);

      const studentRows = await db
        .select()
        .from(students)
        .where(eq(students.schoolId, schoolId))
        .orderBy(desc(students.createdAt));

      const enrollmentRows = await db
        .select()
        .from(enrollments)
        .where(eq(enrollments.schoolId, schoolId));

      const staffRows = await db.select().from(staff).where(eq(staff.schoolId, schoolId));

      // Filter enrollments by session/class if requested
      const activeSession =
        sessionRows.find((s) => (sessionId ? s.id === sessionId : s.isCurrent)) ?? sessionRows[0];

      const filteredEnrollments = enrollmentRows.filter((e) => {
        if (activeSession && e.sessionId !== activeSession.id) return false;
        if (classIdFilter && e.classId !== classIdFilter) return false;
        return e.status === 'active';
      });

      const enrolledStudentIds = new Set(filteredEnrollments.map((e) => e.studentId));
      const activeStudents = studentRows.filter(
        (s) => s.status === 'active' && (classIdFilter ? enrolledStudentIds.has(s.id) : true),
      );

      // Attendance for selectedDate
      const attendanceRows = await db
        .select()
        .from(attendance)
        .where(and(eq(attendance.schoolId, schoolId), eq(attendance.date, selectedDate)));

      const dateAttendance = classIdFilter
        ? attendanceRows.filter((a) => a.classId === classIdFilter)
        : attendanceRows;

      const presentCount = dateAttendance.filter(
        (a) => a.status === 'present' || a.status === 'late',
      ).length;
      const absentCount = dateAttendance.filter((a) => a.status === 'absent').length;
      const totalMarked = dateAttendance.length;
      const attendancePct = totalMarked > 0 ? Math.round((presentCount / totalMarked) * 100) : 0;

      // Invoices, verified payments & expenses
      const invoiceRows = await db.select().from(invoices).where(eq(invoices.schoolId, schoolId));
      const paymentRows = await db.select().from(payments).where(eq(payments.schoolId, schoolId));
      const expenseRows = await db.select().from(expenses).where(eq(expenses.schoolId, schoolId));

      const verifiedPayments = paymentRows.filter((p) => p.verificationStatus === 'verified');
      const totalFeesCollected = verifiedPayments.reduce((sum, p) => sum + p.amount, 0);
      const totalBilled = invoiceRows.reduce((sum, inv) => sum + inv.totalAmount, 0);
      const totalPaidOnInvoices = invoiceRows.reduce((sum, inv) => sum + inv.paidAmount, 0);
      const outstandingFees = Math.max(0, totalBilled - totalPaidOnInvoices);
      const totalExpenses = expenseRows.reduce((sum, ex) => sum + ex.amount, 0);

      // Upcoming examinations
      const examRows = await db
        .select()
        .from(examinations)
        .where(eq(examinations.schoolId, schoolId))
        .orderBy(desc(examinations.startDate));

      // Recent notices
      const noticeRows = await db
        .select()
        .from(notices)
        .where(eq(notices.schoolId, schoolId))
        .orderBy(desc(notices.createdAt))
        .limit(6);

      // All attendance records for monthly chart aggregation
      const allAttRows = await db
        .select()
        .from(attendance)
        .where(eq(attendance.schoolId, schoolId));

      const monthNames = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const attendanceByMonthMap = new Map<string, { present: number; total: number }>();
      for (const row of allAttRows) {
        const m = row.date.slice(0, 7);
        const cur = attendanceByMonthMap.get(m) ?? { present: 0, total: 0 };
        cur.total += 1;
        if (row.status === 'present' || row.status === 'late') cur.present += 1;
        attendanceByMonthMap.set(m, cur);
      }

      const monthlyAttendanceChart = Array.from(attendanceByMonthMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(-6)
        .map(([month, val]) => ({
          month,
          rate: val.total > 0 ? Math.round((val.present / val.total) * 100) : 0,
          present: val.present,
          total: val.total,
        }));

      // Fee collection vs expenses by month
      const feeByMonth = new Map<string, { collected: number; expense: number }>();
      for (const p of verifiedPayments) {
        const m = new Date(p.paidAt).toISOString().slice(0, 7);
        const cur = feeByMonth.get(m) ?? { collected: 0, expense: 0 };
        cur.collected += p.amount;
        feeByMonth.set(m, cur);
      }
      for (const ex of expenseRows) {
        const m = ex.expenseDate.slice(0, 7);
        const cur = feeByMonth.get(m) ?? { collected: 0, expense: 0 };
        cur.expense += ex.amount;
        feeByMonth.set(m, cur);
      }
      const monthlyFinanceChart = Array.from(feeByMonth.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(-6)
        .map(([month, val]) => ({
          month,
          collected: val.collected,
          expense: val.expense,
        }));

      // Class-wise student distribution
      const classDistribution = classRows.map((cls) => ({
        name: cls.name,
        nameBn: cls.nameBn,
        students: filteredEnrollments.filter((e) => e.classId === cls.id).length,
      }));

      // Admission trend by month
      const admMap = new Map<string, number>();
      for (const st of studentRows) {
        const m = new Date(st.createdAt).toISOString().slice(0, 7);
        admMap.set(m, (admMap.get(m) ?? 0) + 1);
      }
      const admissionTrendChart = Array.from(admMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(-6)
        .map(([month, admissions]) => ({ month, admissions }));

      const teachersCount = staffRows.filter((s) => s.roleType === 'teacher' && s.status === 'active').length;
      const employeesCount = staffRows.filter((s) => s.roleType === 'employee' && s.status === 'active').length;

      res.json({
        school,
        settings,
        role: req.schoolRole,
        sessions: sessionRows,
        classes: classRows,
        kpis: {
          totalStudents: activeStudents.length,
          pendingAdmissions: studentRows.filter((s) => s.status === 'pending').length,
          totalTeachers: teachersCount,
          totalEmployees: employeesCount,
          selectedDate,
          presentToday: presentCount,
          absentToday: absentCount,
          markedToday: totalMarked,
          attendancePercentage: attendancePct,
          totalFeesCollected,
          outstandingFees,
          totalExpenses,
        },
        charts: {
          monthlyAttendance:
            monthlyAttendanceChart.length > 0
              ? monthlyAttendanceChart
              : monthNames.slice(-1).map((m) => ({ month: m, rate: attendancePct, present: presentCount, total: totalMarked })),
          monthlyFinance: monthlyFinanceChart,
          classDistribution,
          admissionTrend: admissionTrendChart,
        },
        recentAdmissions: studentRows.slice(0, 5),
        upcomingExaminations: examRows.slice(0, 4),
        recentNotices: noticeRows,
      });
    } catch (error) {
      console.error('Dashboard error:', error);
      res.status(500).json({ error: 'Failed to load dashboard metrics.' });
    }
  },
);

// ============================================================================
// 2. ACADEMIC STRUCTURE & SCHOOL SETTINGS
// ============================================================================
schoolCoreRouter.get(
  '/schools/:schoolId/academic/overview',
  requireAuth,
  requireSchoolAccess(),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const [
        sessionRows,
        shiftRows,
        classRows,
        sectionRows,
        subjectRows,
        scaleRows,
        [settingsRow],
        staffRows,
      ] = await Promise.all([
        db.select().from(academicSessions).where(eq(academicSessions.schoolId, schoolId)),
        db.select().from(shifts).where(eq(shifts.schoolId, schoolId)),
        db.select().from(classes).where(eq(classes.schoolId, schoolId)).orderBy(classes.levelOrder),
        db.select().from(sections).where(eq(sections.schoolId, schoolId)),
        db.select().from(subjects).where(eq(subjects.schoolId, schoolId)),
        db.select().from(gradingScales).where(eq(gradingScales.schoolId, schoolId)),
        db.select().from(schoolSettings).where(eq(schoolSettings.schoolId, schoolId)),
        db.select().from(staff).where(eq(staff.schoolId, schoolId)),
      ]);

      res.json({
        sessions: sessionRows,
        shifts: shiftRows,
        classes: classRows,
        sections: sectionRows,
        subjects: subjectRows,
        gradingScales: scaleRows,
        settings: settingsRow ?? null,
        teachers: staffRows.filter((s) => s.roleType === 'teacher'),
      });
    } catch (error) {
      console.error('Academic overview error:', error);
      res.status(500).json({ error: 'Failed to load academic configuration.' });
    }
  },
);

schoolCoreRouter.post(
  '/schools/:schoolId/academic/sessions',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const { name, startDate, endDate, isCurrent } = req.body ?? {};
      if (!name || !startDate || !endDate) {
        res.status(400).json({ error: 'Session name, startDate, and endDate are required.' });
        return;
      }
      if (isCurrent) {
        await db
          .update(academicSessions)
          .set({ isCurrent: false })
          .where(eq(academicSessions.schoolId, schoolId));
      }
      const [created] = await db
        .insert(academicSessions)
        .values({ schoolId, name: String(name), startDate: String(startDate), endDate: String(endDate), isCurrent: Boolean(isCurrent) })
        .returning();
      res.status(201).json({ session: created });
    } catch (error) {
      console.error('Create session error:', error);
      res.status(500).json({ error: 'Failed to create academic session.' });
    }
  },
);

schoolCoreRouter.post(
  '/schools/:schoolId/academic/classes',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const { name, nameBn, levelOrder, category, hasGroups } = req.body ?? {};
      if (!name) {
        res.status(400).json({ error: 'Class name is required.' });
        return;
      }
      const [cls] = await db
        .insert(classes)
        .values({
          schoolId,
          name: String(name),
          nameBn: String(nameBn ?? ''),
          levelOrder: Number(levelOrder ?? 1),
          category: category === 'high_school' ? 'high_school' : 'kindergarten',
          hasGroups: Boolean(hasGroups),
        })
        .returning();
      res.status(201).json({ class: cls });
    } catch (error) {
      console.error('Create class error:', error);
      res.status(500).json({ error: 'Failed to create class.' });
    }
  },
);

schoolCoreRouter.post(
  '/schools/:schoolId/academic/sections',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const { classId, shiftId, name, capacity, classTeacherStaffId, roomNumber } = req.body ?? {};
      if (!classId || !name) {
        res.status(400).json({ error: 'Class and section name are required.' });
        return;
      }
      const [sec] = await db
        .insert(sections)
        .values({
          schoolId,
          classId: Number(classId),
          shiftId: shiftId ? Number(shiftId) : null,
          name: String(name),
          capacity: Number(capacity ?? 40),
          classTeacherStaffId: classTeacherStaffId ? Number(classTeacherStaffId) : null,
          roomNumber: String(roomNumber ?? '101'),
        })
        .returning();
      res.status(201).json({ section: sec });
    } catch (error) {
      console.error('Create section error:', error);
      res.status(500).json({ error: 'Failed to create section.' });
    }
  },
);

schoolCoreRouter.post(
  '/schools/:schoolId/academic/subjects',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const { classId, name, nameBn, code, groupName, subjectType, fullMarks, passMarks } =
        req.body ?? {};
      if (!classId || !name) {
        res.status(400).json({ error: 'Class and subject name are required.' });
        return;
      }
      const [sub] = await db
        .insert(subjects)
        .values({
          schoolId,
          classId: Number(classId),
          name: String(name),
          nameBn: String(nameBn ?? ''),
          code: String(code ?? '101'),
          groupName: String(groupName ?? 'general'),
          subjectType: String(subjectType ?? 'compulsory'),
          fullMarks: Number(fullMarks ?? 100),
          passMarks: Number(passMarks ?? 33),
        })
        .returning();
      res.status(201).json({ subject: sub });
    } catch (error) {
      console.error('Create subject error:', error);
      res.status(500).json({ error: 'Failed to create subject.' });
    }
  },
);

schoolCoreRouter.put(
  '/schools/:schoolId/academic/grading-scales',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const { id, name, rules, fourthSubjectThreshold } = req.body ?? {};
      const validRules = Array.isArray(rules) && rules.length > 0 ? rules : DEFAULT_NCTB_GRADING_RULES;

      if (id) {
        const [updated] = await db
          .update(gradingScales)
          .set({
            name: String(name || 'Custom NCTB Scale'),
            rulesJson: validRules,
            fourthSubjectThreshold: String(fourthSubjectThreshold ?? '2.00'),
          })
          .where(and(eq(gradingScales.id, Number(id)), eq(gradingScales.schoolId, schoolId)))
          .returning();
        res.json({ gradingScale: updated });
        return;
      }

      const [created] = await db
        .insert(gradingScales)
        .values({
          schoolId,
          name: String(name || 'Bangladesh NCTB Scale'),
          rulesJson: validRules,
          fourthSubjectThreshold: String(fourthSubjectThreshold ?? '2.00'),
          isDefault: true,
        })
        .returning();
      res.status(201).json({ gradingScale: created });
    } catch (error) {
      console.error('Grading scale error:', error);
      res.status(500).json({ error: 'Failed to save grading scale.' });
    }
  },
);

schoolCoreRouter.patch(
  '/schools/:schoolId/academic/settings',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const {
        smsProvider,
        smsEnabled,
        smsCostPerSegmentBdt,
        paymentGateway,
        enableKindergartenNumericMarks,
        principalSignatureLabel,
        defaultLanguage,
      } = req.body ?? {};

      const updates: Partial<typeof schoolSettings.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (typeof smsProvider === 'string') updates.smsProvider = smsProvider;
      if (typeof smsEnabled === 'boolean') updates.smsEnabled = smsEnabled;
      if (smsCostPerSegmentBdt !== undefined)
        updates.smsCostPerSegmentBdt = String(smsCostPerSegmentBdt);
      if (typeof paymentGateway === 'string') updates.paymentGateway = paymentGateway;
      if (typeof enableKindergartenNumericMarks === 'boolean')
        updates.enableKindergartenNumericMarks = enableKindergartenNumericMarks;
      if (typeof principalSignatureLabel === 'string')
        updates.principalSignatureLabel = principalSignatureLabel;
      if (typeof defaultLanguage === 'string') updates.defaultLanguage = defaultLanguage;

      const [updated] = await db
        .update(schoolSettings)
        .set(updates)
        .where(eq(schoolSettings.schoolId, schoolId))
        .returning();
      res.json({ settings: updated });
    } catch (error) {
      console.error('Update settings error:', error);
      res.status(500).json({ error: 'Failed to update school settings.' });
    }
  },
);

// ============================================================================
// 3. STUDENTS, ADMISSIONS, GUARDIANS & PROMOTION
// ============================================================================
schoolCoreRouter.get(
  '/schools/:schoolId/students',
  requireAuth,
  requireSchoolAccess(),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const search = String(req.query.search || '').toLowerCase().trim();
      const classIdFilter = req.query.classId ? Number(req.query.classId) : null;
      const statusFilter = String(req.query.status || '').trim();

      const stuRows = await db
        .select()
        .from(students)
        .where(eq(students.schoolId, schoolId))
        .orderBy(desc(students.createdAt));
      const enrollRows = await db
        .select()
        .from(enrollments)
        .where(eq(enrollments.schoolId, schoolId));
      const classRows = await db.select().from(classes).where(eq(classes.schoolId, schoolId));
      const sectionRows = await db.select().from(sections).where(eq(sections.schoolId, schoolId));
      const sgRows = await db
        .select()
        .from(studentGuardians)
        .where(eq(studentGuardians.schoolId, schoolId));
      const guardianRows = await db
        .select()
        .from(guardians)
        .where(eq(guardians.schoolId, schoolId));

      // Guardian / Student role isolation
      let allowedStudentIds: Set<number> | null = null;
      if (req.schoolRole === 'guardian') {
        const myGuardians = guardianRows.filter(
          (g) => g.userId === req.authUser!.id || g.email.toLowerCase() === req.authUser!.email,
        );
        const myGuardianIds = new Set(myGuardians.map((g) => g.id));
        allowedStudentIds = new Set(
          sgRows.filter((link) => myGuardianIds.has(link.guardianId)).map((link) => link.studentId),
        );
      } else if (req.schoolRole === 'student') {
        allowedStudentIds = new Set(
          stuRows.filter((s) => s.userId === req.authUser!.id).map((s) => s.id),
        );
      }

      const classMap = new Map(classRows.map((c) => [c.id, c]));
      const sectionMap = new Map(sectionRows.map((s) => [s.id, s]));

      const enriched = stuRows
        .filter((s) => {
          if (allowedStudentIds && !allowedStudentIds.has(s.id)) return false;
          if (statusFilter && s.status !== statusFilter) return false;
          const activeEnr = enrollRows.find((e) => e.studentId === s.id && e.status === 'active');
          if (req.schoolRole === 'teacher' && req.assignedClassIds && req.assignedClassIds.length > 0) {
            if (!activeEnr || !req.assignedClassIds.includes(activeEnr.classId)) return false;
          }
          if (classIdFilter && (!activeEnr || activeEnr.classId !== classIdFilter)) return false;
          if (search) {
            const hay = `${s.nameEn} ${s.nameBn} ${s.studentCode} ${s.fatherName} ${s.emergencyContact}`.toLowerCase();
            if (!hay.includes(search)) return false;
          }
          return true;
        })
        .map((s) => {
          const activeEnr = enrollRows.find((e) => e.studentId === s.id && e.status === 'active');
          const cls = activeEnr ? classMap.get(activeEnr.classId) : undefined;
          const sec = activeEnr?.sectionId ? sectionMap.get(activeEnr.sectionId) : undefined;
          return {
            ...s,
            enrollment: activeEnr
              ? {
                  ...activeEnr,
                  className: cls?.name ?? '',
                  classNameBn: cls?.nameBn ?? '',
                  sectionName: sec?.name ?? '',
                }
              : null,
          };
        });

      res.json({ students: enriched });
    } catch (error) {
      console.error('List students error:', error);
      res.status(500).json({ error: 'Failed to load students.' });
    }
  },
);

schoolCoreRouter.post(
  '/schools/:schoolId/students',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const body = req.body ?? {};
      const {
        nameEn,
        nameBn,
        dob,
        gender,
        bloodGroup,
        photoUrl,
        presentAddress,
        permanentAddress,
        previousSchool,
        fatherName,
        motherName,
        emergencyContact,
        medicalNotes,
        guardianConsent,
        classId,
        sectionId,
        shiftId,
        sessionId,
        academicGroup,
        rollNumber,
        guardianName,
        guardianPhone,
        guardianEmail,
        guardianRelationship,
        initialStatus,
      } = body;

      if (!nameEn || !dob || !gender || !classId) {
        res.status(400).json({
          error: 'Student English name, date of birth, gender, and class are required.',
        });
        return;
      }
      if (!guardianConsent) {
        res.status(400).json({
          error: 'Guardian consent is required to collect and store student records.',
        });
        return;
      }

      // Check student limit
      const [school] = await db.select().from(schools).where(eq(schools.id, schoolId));
      const [{ value: currentCount }] = await db
        .select({ value: sql<number>`count(*)` })
        .from(students)
        .where(eq(students.schoolId, schoolId));

      if (school && Number(currentCount) >= school.studentLimit) {
        res.status(403).json({
          error: `Student limit (${school.studentLimit}) reached for current subscription plan.`,
        });
        return;
      }

      // Determine active session
      const sessionRows = await db
        .select()
        .from(academicSessions)
        .where(eq(academicSessions.schoolId, schoolId));
      const targetSession =
        sessionRows.find((s) => (sessionId ? s.id === Number(sessionId) : s.isCurrent)) ??
        sessionRows[0];
      if (!targetSession) {
        res.status(400).json({ error: 'No academic session configured.' });
        return;
      }

      const studentCode = `${school?.code.slice(0, 4) || 'STU'}-${targetSession.name}-${String(
        Number(currentCount) + 1,
      ).padStart(4, '0')}`;

      const [createdStudent] = await db
        .insert(students)
        .values({
          schoolId,
          studentCode,
          nameEn: String(nameEn).trim(),
          nameBn: String(nameBn ?? '').trim(),
          dob: String(dob),
          gender: String(gender),
          bloodGroup: String(bloodGroup ?? ''),
          photoUrl: String(photoUrl ?? ''),
          presentAddress: String(presentAddress ?? ''),
          permanentAddress: String(permanentAddress ?? ''),
          previousSchool: String(previousSchool ?? ''),
          fatherName: String(fatherName ?? ''),
          motherName: String(motherName ?? ''),
          emergencyContact: String(emergencyContact ?? guardianPhone ?? ''),
          medicalNotes: String(medicalNotes ?? ''),
          guardianConsent: Boolean(guardianConsent),
          status: initialStatus === 'pending' ? 'pending' : 'active',
        })
        .returning();

      const [createdEnrollment] = await db
        .insert(enrollments)
        .values({
          schoolId,
          studentId: createdStudent.id,
          sessionId: targetSession.id,
          classId: Number(classId),
          sectionId: sectionId ? Number(sectionId) : null,
          shiftId: shiftId ? Number(shiftId) : null,
          academicGroup: String(academicGroup ?? 'general'),
          rollNumber: Number(rollNumber ?? 1),
          status: 'active',
        })
        .returning();

      // Create & link Guardian
      const [createdGuardian] = await db
        .insert(guardians)
        .values({
          schoolId,
          nameEn: String(guardianName || fatherName || 'Guardian'),
          phone: String(guardianPhone || emergencyContact || ''),
          email: String(guardianEmail || '').toLowerCase(),
          address: String(presentAddress || ''),
        })
        .returning();

      await db.insert(studentGuardians).values({
        schoolId,
        studentId: createdStudent.id,
        guardianId: createdGuardian.id,
        relationship: String(guardianRelationship || 'Father'),
        isPrimary: true,
        isEmergency: true,
      });

      await writeAuditLog({
        schoolId,
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        action: 'STUDENT_ADMITTED',
        resourceType: 'student',
        resourceId: createdStudent.id,
        metadata: { studentCode, classId },
      });

      res.status(201).json({
        student: createdStudent,
        enrollment: createdEnrollment,
        guardian: createdGuardian,
      });
    } catch (error) {
      console.error('Admit student error:', error);
      res.status(500).json({ error: 'Failed to admit student.' });
    }
  },
);

schoolCoreRouter.get(
  '/schools/:schoolId/students/:studentId',
  requireAuth,
  requireSchoolAccess(),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const studentId = Number(req.params.studentId);

      const [student] = await db
        .select()
        .from(students)
        .where(and(eq(students.id, studentId), eq(students.schoolId, schoolId)));
      if (!student) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }

      const [
        enrollmentRows,
        sgLinks,
        attRows,
        markRows,
        invoiceRows,
        paymentRows,
        classRows,
      ] = await Promise.all([
        db
          .select()
          .from(enrollments)
          .where(and(eq(enrollments.studentId, studentId), eq(enrollments.schoolId, schoolId))),
        db
          .select()
          .from(studentGuardians)
          .where(and(eq(studentGuardians.studentId, studentId), eq(studentGuardians.schoolId, schoolId))),
        db
          .select()
          .from(attendance)
          .where(and(eq(attendance.studentId, studentId), eq(attendance.schoolId, schoolId)))
          .orderBy(desc(attendance.date))
          .limit(30),
        db
          .select()
          .from(marks)
          .where(and(eq(marks.studentId, studentId), eq(marks.schoolId, schoolId))),
        db
          .select()
          .from(invoices)
          .where(and(eq(invoices.studentId, studentId), eq(invoices.schoolId, schoolId)))
          .orderBy(desc(invoices.createdAt)),
        db
          .select()
          .from(payments)
          .where(and(eq(payments.studentId, studentId), eq(payments.schoolId, schoolId)))
          .orderBy(desc(payments.paidAt)),
        db.select().from(classes).where(eq(classes.schoolId, schoolId)),
      ]);

      const guardianIds = sgLinks.map((l) => l.guardianId);
      const linkedGuardians =
        guardianIds.length > 0
          ? await db
              .select()
              .from(guardians)
              .where(and(eq(guardians.schoolId, schoolId), inArray(guardians.id, guardianIds)))
          : [];

      const activeEnr = enrollmentRows.find((e) => e.status === 'active');
      const hwRows = activeEnr
        ? await db
            .select()
            .from(homework)
            .where(and(eq(homework.schoolId, schoolId), eq(homework.classId, activeEnr.classId)))
            .orderBy(desc(homework.createdAt))
        : [];

      res.json({
        student,
        enrollments: enrollmentRows.map((e) => ({
          ...e,
          className: classRows.find((c) => c.id === e.classId)?.name ?? '',
        })),
        guardians: linkedGuardians,
        attendanceHistory: attRows,
        marks: markRows,
        invoices: invoiceRows,
        payments: paymentRows,
        homework: hwRows,
      });
    } catch (error) {
      console.error('Student profile error:', error);
      res.status(500).json({ error: 'Failed to load student profile.' });
    }
  },
);

schoolCoreRouter.patch(
  '/schools/:schoolId/students/:studentId',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const studentId = Number(req.params.studentId);
      const { status, nameEn, nameBn, emergencyContact, medicalNotes, presentAddress } =
        req.body ?? {};

      const updates: Partial<typeof students.$inferInsert> = {};
      if (status === 'active' || status === 'pending' || status === 'archived' || status === 'transferred') {
        updates.status = status;
      }
      if (typeof nameEn === 'string') updates.nameEn = nameEn;
      if (typeof nameBn === 'string') updates.nameBn = nameBn;
      if (typeof emergencyContact === 'string') updates.emergencyContact = emergencyContact;
      if (typeof medicalNotes === 'string') updates.medicalNotes = medicalNotes;
      if (typeof presentAddress === 'string') updates.presentAddress = presentAddress;

      const [updated] = await db
        .update(students)
        .set(updates)
        .where(and(eq(students.id, studentId), eq(students.schoolId, schoolId)))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }
      res.json({ student: updated });
    } catch (error) {
      console.error('Update student error:', error);
      res.status(500).json({ error: 'Failed to update student record.' });
    }
  },
);

schoolCoreRouter.post(
  '/schools/:schoolId/students/promote',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const { studentIds, targetSessionId, targetClassId, targetSectionId } = req.body ?? {};
      if (!Array.isArray(studentIds) || studentIds.length === 0 || !targetSessionId || !targetClassId) {
        res.status(400).json({ error: 'studentIds, targetSessionId, and targetClassId are required.' });
        return;
      }

      let promotedCount = 0;
      for (let i = 0; i < studentIds.length; i++) {
        const sid = Number(studentIds[i]);
        await db
          .update(enrollments)
          .set({ status: 'promoted' })
          .where(
            and(
              eq(enrollments.schoolId, schoolId),
              eq(enrollments.studentId, sid),
              eq(enrollments.status, 'active'),
            ),
          );

        await db.insert(enrollments).values({
          schoolId,
          studentId: sid,
          sessionId: Number(targetSessionId),
          classId: Number(targetClassId),
          sectionId: targetSectionId ? Number(targetSectionId) : null,
          rollNumber: i + 1,
          status: 'active',
        });
        promotedCount += 1;
      }

      res.json({ promotedCount });
    } catch (error) {
      console.error('Promote students error:', error);
      res.status(500).json({ error: 'Failed to promote students.' });
    }
  },
);

// ============================================================================
// 4. ATTENDANCE & OFFLINE SYNC ENGINE
// ============================================================================
schoolCoreRouter.get(
  '/schools/:schoolId/attendance',
  requireAuth,
  requireSchoolAccess(),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const date = String(req.query.date || getDhakaToday());
      const classId = req.query.classId ? Number(req.query.classId) : null;
      const period = String(req.query.period || 'daily');

      const records = await db
        .select()
        .from(attendance)
        .where(
          and(
            eq(attendance.schoolId, schoolId),
            eq(attendance.date, date),
            eq(attendance.period, period),
          ),
        );

      const filtered = classId ? records.filter((r) => r.classId === classId) : records;
      const syncLogs = await db
        .select()
        .from(attendanceSyncLogs)
        .where(eq(attendanceSyncLogs.schoolId, schoolId))
        .orderBy(desc(attendanceSyncLogs.createdAt))
        .limit(10);

      res.json({ date, period, records: filtered, syncLogs });
    } catch (error) {
      console.error('Attendance fetch error:', error);
      res.status(500).json({ error: 'Failed to load attendance records.' });
    }
  },
);

schoolCoreRouter.post(
  '/schools/:schoolId/attendance/sync',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin', 'teacher']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const { records, deviceInfo } = req.body ?? {};
      if (!Array.isArray(records) || records.length === 0) {
        res.status(400).json({ error: 'Attendance records array is required.' });
        return;
      }

      let syncedCount = 0;
      let conflictCount = 0;

      for (const item of records) {
        const studentId = Number(item.studentId);
        const classId = Number(item.classId);
        const sectionId = item.sectionId ? Number(item.sectionId) : null;
        const date = String(item.date || getDhakaToday());
        const period = String(item.period || 'daily');
        const status =
          item.status === 'present' ||
          item.status === 'absent' ||
          item.status === 'late' ||
          item.status === 'leave'
            ? item.status
            : 'present';
        const clientRecordId = String(item.clientRecordId || '');
        const clientTimestamp = item.clientTimestamp ? new Date(item.clientTimestamp) : new Date();

        // Teacher permission boundary
        if (
          req.schoolRole === 'teacher' &&
          req.assignedClassIds &&
          req.assignedClassIds.length > 0 &&
          !req.assignedClassIds.includes(classId)
        ) {
          conflictCount += 1;
          continue;
        }

        const existing = await db
          .select()
          .from(attendance)
          .where(
            and(
              eq(attendance.schoolId, schoolId),
              eq(attendance.studentId, studentId),
              eq(attendance.date, date),
              eq(attendance.period, period),
            ),
          )
          .limit(1);

        if (existing.length > 0) {
          // Conflict-safe: if same clientRecordId already synced, skip duplicate; if server record is newer, count conflict
          if (existing[0].clientRecordId && existing[0].clientRecordId === clientRecordId) {
            continue;
          }
          if (existing[0].updatedAt > clientTimestamp && item.fromOfflineQueue) {
            conflictCount += 1;
            continue;
          }

          await db
            .update(attendance)
            .set({
              status,
              notes: String(item.notes ?? ''),
              clientRecordId,
              markedByUserId: req.authUser!.id,
              updatedAt: new Date(),
            })
            .where(eq(attendance.id, existing[0].id));
          syncedCount += 1;
        } else {
          await db.insert(attendance).values({
            schoolId,
            classId,
            sectionId,
            studentId,
            date,
            period,
            status,
            clientRecordId,
            notes: String(item.notes ?? ''),
            markedByUserId: req.authUser!.id,
          });
          syncedCount += 1;

          // Create in-app notification for absent student if guardian user exists
          if (status === 'absent') {
            const links = await db
              .select({ userId: guardians.userId, nameEn: students.nameEn })
              .from(studentGuardians)
              .innerJoin(guardians, eq(studentGuardians.guardianId, guardians.id))
              .innerJoin(students, eq(studentGuardians.studentId, students.id))
              .where(
                and(
                  eq(studentGuardians.schoolId, schoolId),
                  eq(studentGuardians.studentId, studentId),
                ),
              );

            for (const link of links) {
              if (link.userId) {
                await db.insert(notifications).values({
                  schoolId,
                  userId: link.userId,
                  title: 'Absence Alert',
                  message: `${link.nameEn} was marked absent on ${date}.`,
                  channel: 'in_app',
                });
              }
            }
          }
        }
      }

      await db.insert(attendanceSyncLogs).values({
        schoolId,
        userId: req.authUser!.id,
        syncedCount,
        conflictCount,
        deviceInfo: String(deviceInfo || 'web-client'),
      });

      res.json({
        syncedCount,
        conflictCount,
        message: 'Attendance synchronized successfully.',
      });
    } catch (error) {
      console.error('Attendance sync error:', error);
      res.status(500).json({ error: 'Failed to synchronize attendance.' });
    }
  },
);
