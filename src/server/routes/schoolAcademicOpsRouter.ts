import { Router } from 'express';
import { and, desc, eq, ne } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  academicSessions,
  auditLogs,
  authorizedPickups,
  classes,
  dailyDiaries,
  documents,
  enrollments,
  examinations,
  examinationSubjects,
  expenses,
  feeTypes,
  gradingScales,
  guardians,
  homework,
  invoiceItems,
  invoices,
  kindergartenAssessments,
  marks,
  notices,
  notifications,
  payments,
  payrollRecords,
  pickupLogs,
  routines,
  schoolSettings,
  sections,
  staff,
  staffAttendance,
  studentGuardians,
  students,
  subjects,
  userRoles,
} from '../../db/schema.ts';
import {
  type AuthRequest,
  requireAuth,
  requireSchoolAccess,
  writeAuditLog,
} from '../../middleware/auth.ts';
import {
  calculateStudentGpaWithFourthSubject,
  computeSubjectGrade,
  DEFAULT_NCTB_GRADING_RULES,
  estimateSmsCost,
} from '../../lib/grading.ts';

export const schoolAcademicOpsRouter = Router();

// ============================================================================
// 1. EXAMINATIONS, MARKS, KINDERGARTEN SKILLS & NCTB TABULATION
// ============================================================================
schoolAcademicOpsRouter.get(
  '/schools/:schoolId/examinations',
  requireAuth,
  requireSchoolAccess(),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const [examRows, examSubRows, scaleRows] = await Promise.all([
        db
          .select()
          .from(examinations)
          .where(eq(examinations.schoolId, schoolId))
          .orderBy(desc(examinations.createdAt)),
        db.select().from(examinationSubjects).where(eq(examinationSubjects.schoolId, schoolId)),
        db.select().from(gradingScales).where(eq(gradingScales.schoolId, schoolId)),
      ]);

      // Guardians & Students only see published examinations
      const visibleExams =
        req.schoolRole === 'guardian' || req.schoolRole === 'student'
          ? examRows.filter((e) => e.isPublished)
          : examRows;

      res.json({
        examinations: visibleExams,
        examinationSubjects: examSubRows,
        gradingScales: scaleRows,
      });
    } catch (error) {
      console.error('Examinations fetch error:', error);
      res.status(500).json({ error: 'Failed to load examinations.' });
    }
  },
);

schoolAcademicOpsRouter.post(
  '/schools/:schoolId/examinations',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const { name, nameBn, examType, startDate, endDate, sessionId, gradingScaleId } =
        req.body ?? {};
      if (!name || !startDate || !endDate) {
        res.status(400).json({ error: 'Examination name, startDate, and endDate are required.' });
        return;
      }

      const sessions = await db
        .select()
        .from(academicSessions)
        .where(eq(academicSessions.schoolId, schoolId));
      const targetSession =
        sessions.find((s) => (sessionId ? s.id === Number(sessionId) : s.isCurrent)) ?? sessions[0];
      if (!targetSession) {
        res.status(400).json({ error: 'No academic session found.' });
        return;
      }

      const [exam] = await db
        .insert(examinations)
        .values({
          schoolId,
          sessionId: targetSession.id,
          name: String(name),
          nameBn: String(nameBn ?? ''),
          examType: String(examType ?? 'half_yearly'),
          startDate: String(startDate),
          endDate: String(endDate),
          gradingScaleId: gradingScaleId ? Number(gradingScaleId) : null,
        })
        .returning();

      res.status(201).json({ examination: exam });
    } catch (error) {
      console.error('Create exam error:', error);
      res.status(500).json({ error: 'Failed to create examination.' });
    }
  },
);

schoolAcademicOpsRouter.post(
  '/schools/:schoolId/examinations/:examId/subjects',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const examId = Number(req.params.examId);
      const {
        classId,
        subjectId,
        fullMarks,
        passMarks,
        writtenFull,
        mcqFull,
        practicalFull,
        examDate,
        startTime,
        roomNumber,
      } = req.body ?? {};

      if (!classId || !subjectId) {
        res.status(400).json({ error: 'classId and subjectId are required.' });
        return;
      }

      const [created] = await db
        .insert(examinationSubjects)
        .values({
          schoolId,
          examinationId: examId,
          classId: Number(classId),
          subjectId: Number(subjectId),
          fullMarks: Number(fullMarks ?? 100),
          passMarks: Number(passMarks ?? 33),
          writtenFull: Number(writtenFull ?? 70),
          mcqFull: Number(mcqFull ?? 30),
          practicalFull: Number(practicalFull ?? 0),
          examDate: String(examDate ?? ''),
          startTime: String(startTime ?? '10:00'),
          roomNumber: String(roomNumber ?? ''),
        })
        .returning();

      res.status(201).json({ examinationSubject: created });
    } catch (error) {
      console.error('Add exam subject error:', error);
      res.status(500).json({ error: 'Failed to configure examination subject.' });
    }
  },
);

schoolAcademicOpsRouter.post(
  '/schools/:schoolId/examinations/:examId/marks',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin', 'teacher']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const examId = Number(req.params.examId);
      const { entries } = req.body ?? {};
      if (!Array.isArray(entries) || entries.length === 0) {
        res.status(400).json({ error: 'Marks entries array is required.' });
        return;
      }

      const [exam] = await db
        .select()
        .from(examinations)
        .where(and(eq(examinations.id, examId), eq(examinations.schoolId, schoolId)));
      if (!exam) {
        res.status(404).json({ error: 'Examination not found.' });
        return;
      }
      if (exam.isLocked) {
        res.status(403).json({ error: 'Examination results are locked and cannot be modified.' });
        return;
      }

      const scaleRows = await db
        .select()
        .from(gradingScales)
        .where(eq(gradingScales.schoolId, schoolId));
      const scale =
        scaleRows.find((s) => s.id === exam.gradingScaleId) ??
        scaleRows.find((s) => s.isDefault) ??
        scaleRows[0];
      const rules = scale?.rulesJson ?? DEFAULT_NCTB_GRADING_RULES;

      const subjectRows = await db.select().from(subjects).where(eq(subjects.schoolId, schoolId));
      const subjectMap = new Map(subjectRows.map((s) => [s.id, s]));

      const savedMarks = [];
      for (const item of entries) {
        const studentId = Number(item.studentId);
        const subjectId = Number(item.subjectId);

        // Teacher permission check on assigned subjects
        if (
          req.schoolRole === 'teacher' &&
          req.assignedSubjectIds &&
          req.assignedSubjectIds.length > 0 &&
          !req.assignedSubjectIds.includes(subjectId)
        ) {
          res.status(403).json({ error: 'Teacher cannot enter marks for unassigned subjects.' });
          return;
        }

        const sub = subjectMap.get(subjectId);
        const fullMarks = Number(item.fullMarks ?? sub?.fullMarks ?? 100);
        const passMarks = Number(item.passMarks ?? sub?.passMarks ?? 33);
        const written = Number(item.writtenMarks ?? 0);
        const mcq = Number(item.mcqMarks ?? 0);
        const practical = Number(item.practicalMarks ?? 0);
        const total = written + mcq + practical;

        const computed = computeSubjectGrade(total, fullMarks, passMarks, rules);

        const [saved] = await db
          .insert(marks)
          .values({
            schoolId,
            examinationId: examId,
            studentId,
            subjectId,
            writtenMarks: written.toFixed(2),
            mcqMarks: mcq.toFixed(2),
            practicalMarks: practical.toFixed(2),
            totalMarks: total.toFixed(2),
            letterGrade: computed.letterGrade,
            gpa: computed.gpa.toFixed(2),
            isFourthSubject: Boolean(item.isFourthSubject ?? sub?.subjectType === 'fourth'),
            enteredByUserId: req.authUser!.id,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: [marks.examinationId, marks.studentId, marks.subjectId],
            set: {
              writtenMarks: written.toFixed(2),
              mcqMarks: mcq.toFixed(2),
              practicalMarks: practical.toFixed(2),
              totalMarks: total.toFixed(2),
              letterGrade: computed.letterGrade,
              gpa: computed.gpa.toFixed(2),
              isFourthSubject: Boolean(item.isFourthSubject ?? sub?.subjectType === 'fourth'),
              enteredByUserId: req.authUser!.id,
              updatedAt: new Date(),
            },
          })
          .returning();

        savedMarks.push(saved);
      }

      res.json({ marks: savedMarks });
    } catch (error) {
      console.error('Save marks error:', error);
      res.status(500).json({ error: 'Failed to save marks.' });
    }
  },
);

schoolAcademicOpsRouter.post(
  '/schools/:schoolId/examinations/:examId/kindergarten',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin', 'teacher']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const examId = Number(req.params.examId);
      const {
        studentId,
        languageSkill,
        numbersSkill,
        behaviourSkill,
        motorSkill,
        creativitySkill,
        teacherComment,
      } = req.body ?? {};

      if (!studentId) {
        res.status(400).json({ error: 'studentId is required.' });
        return;
      }

      const [saved] = await db
        .insert(kindergartenAssessments)
        .values({
          schoolId,
          examinationId: examId,
          studentId: Number(studentId),
          languageSkill: String(languageSkill || 'Developing'),
          numbersSkill: String(numbersSkill || 'Developing'),
          behaviourSkill: String(behaviourSkill || 'Good'),
          motorSkill: String(motorSkill || 'Good'),
          creativitySkill: String(creativitySkill || 'Good'),
          teacherComment: String(teacherComment || ''),
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [kindergartenAssessments.examinationId, kindergartenAssessments.studentId],
          set: {
            languageSkill: String(languageSkill || 'Developing'),
            numbersSkill: String(numbersSkill || 'Developing'),
            behaviourSkill: String(behaviourSkill || 'Good'),
            motorSkill: String(motorSkill || 'Good'),
            creativitySkill: String(creativitySkill || 'Good'),
            teacherComment: String(teacherComment || ''),
            updatedAt: new Date(),
          },
        })
        .returning();

      res.json({ assessment: saved });
    } catch (error) {
      console.error('Kindergarten assessment error:', error);
      res.status(500).json({ error: 'Failed to save skill assessment.' });
    }
  },
);

schoolAcademicOpsRouter.get(
  '/schools/:schoolId/examinations/:examId/tabulation',
  requireAuth,
  requireSchoolAccess(),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const examId = Number(req.params.examId);
      const classId = req.query.classId ? Number(req.query.classId) : null;

      const [exam] = await db
        .select()
        .from(examinations)
        .where(and(eq(examinations.id, examId), eq(examinations.schoolId, schoolId)));
      if (!exam) {
        res.status(404).json({ error: 'Examination not found.' });
        return;
      }

      if (
        (req.schoolRole === 'guardian' || req.schoolRole === 'student') &&
        !exam.isPublished
      ) {
        res.status(403).json({ error: 'Results have not been published yet.' });
        return;
      }

      const [
        stuRows,
        enrRows,
        subRows,
        markRows,
        kgRows,
        scaleRows,
        classRows,
      ] = await Promise.all([
        db.select().from(students).where(eq(students.schoolId, schoolId)),
        db.select().from(enrollments).where(eq(enrollments.schoolId, schoolId)),
        db.select().from(subjects).where(eq(subjects.schoolId, schoolId)),
        db
          .select()
          .from(marks)
          .where(and(eq(marks.schoolId, schoolId), eq(marks.examinationId, examId))),
        db
          .select()
          .from(kindergartenAssessments)
          .where(
            and(
              eq(kindergartenAssessments.schoolId, schoolId),
              eq(kindergartenAssessments.examinationId, examId),
            ),
          ),
        db.select().from(gradingScales).where(eq(gradingScales.schoolId, schoolId)),
        db.select().from(classes).where(eq(classes.schoolId, schoolId)),
      ]);

      const scale =
        scaleRows.find((s) => s.id === exam.gradingScaleId) ??
        scaleRows.find((s) => s.isDefault) ??
        scaleRows[0];
      const threshold = Number(scale?.fourthSubjectThreshold ?? 2.0);
      const rules = scale?.rulesJson ?? DEFAULT_NCTB_GRADING_RULES;
      const subjectMap = new Map(subRows.map((s) => [s.id, s]));
      const classMap = new Map(classRows.map((c) => [c.id, c]));

      const activeEnr = enrRows.filter(
        (e) => e.status === 'active' && (classId ? e.classId === classId : true),
      );

      const tabulation = activeEnr.map((enr) => {
        const stu = stuRows.find((s) => s.id === enr.studentId);
        const cls = classMap.get(enr.classId);
        const stuMarks = markRows.filter((m) => m.studentId === enr.studentId);
        const kgEval = kgRows.find((k) => k.studentId === enr.studentId) ?? null;

        const markInputs = stuMarks.map((m) => {
          const sub = subjectMap.get(m.subjectId);
          return {
            subjectId: m.subjectId,
            subjectName: sub?.name ?? 'Subject',
            writtenMarks: Number(m.writtenMarks),
            mcqMarks: Number(m.mcqMarks),
            practicalMarks: Number(m.practicalMarks),
            totalMarks: Number(m.totalMarks),
            fullMarks: sub?.fullMarks ?? 100,
            gpa: Number(m.gpa),
            letterGrade: m.letterGrade,
            isFourthSubject: m.isFourthSubject,
          };
        });

        const summary = calculateStudentGpaWithFourthSubject(markInputs, threshold, rules);

        return {
          studentId: enr.studentId,
          studentCode: stu?.studentCode ?? '',
          nameEn: stu?.nameEn ?? '',
          nameBn: stu?.nameBn ?? '',
          classId: enr.classId,
          className: cls?.name ?? '',
          classCategory: cls?.category ?? 'kindergarten',
          rollNumber: enr.rollNumber,
          academicGroup: enr.academicGroup,
          subjectMarks: markInputs,
          kindergartenAssessment: kgEval,
          ...summary,
        };
      });

      // Rank Merit List
      const sorted = [...tabulation].sort((a, b) => {
        if (b.finalGpa !== a.finalGpa) return b.finalGpa - a.finalGpa;
        if (b.totalMarks !== a.totalMarks) return b.totalMarks - a.totalMarks;
        return a.rollNumber - b.rollNumber;
      });

      const ranked = sorted.map((item, index) => ({
        ...item,
        meritPosition: item.passedAllCompulsory ? index + 1 : null,
      }));

      res.json({ examination: exam, gradingScale: scale ?? null, tabulation: ranked });
    } catch (error) {
      console.error('Tabulation error:', error);
      res.status(500).json({ error: 'Failed to generate tabulation sheet.' });
    }
  },
);

schoolAcademicOpsRouter.patch(
  '/schools/:schoolId/examinations/:examId/workflow',
  requireAuth,
  requireSchoolAccess(['principal']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const examId = Number(req.params.examId);
      const { isApproved, isPublished, isLocked } = req.body ?? {};

      const updates: Partial<typeof examinations.$inferInsert> = {};
      if (typeof isApproved === 'boolean') {
        updates.isApproved = isApproved;
        if (isApproved) updates.approvedByUserId = req.authUser!.id;
      }
      if (typeof isPublished === 'boolean') updates.isPublished = isPublished;
      if (typeof isLocked === 'boolean') updates.isLocked = isLocked;

      const [updated] = await db
        .update(examinations)
        .set(updates)
        .where(and(eq(examinations.id, examId), eq(examinations.schoolId, schoolId)))
        .returning();

      await writeAuditLog({
        schoolId,
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        action: 'EXAM_WORKFLOW_UPDATED',
        resourceType: 'examination',
        resourceId: examId,
        metadata: updates,
      });

      res.json({ examination: updated });
    } catch (error) {
      console.error('Exam workflow error:', error);
      res.status(500).json({ error: 'Failed to update examination status.' });
    }
  },
);

// ============================================================================
// 2. FEES, INVOICES, CASH & MANUAL BKASH PAYMENTS, EXPENSES
// ============================================================================
schoolAcademicOpsRouter.get(
  '/schools/:schoolId/finance/overview',
  requireAuth,
  requireSchoolAccess(),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const [feeTypeRows, invoiceRows, paymentRows, expenseRows, stuRows] = await Promise.all([
        db.select().from(feeTypes).where(eq(feeTypes.schoolId, schoolId)),
        db
          .select()
          .from(invoices)
          .where(eq(invoices.schoolId, schoolId))
          .orderBy(desc(invoices.createdAt)),
        db
          .select()
          .from(payments)
          .where(eq(payments.schoolId, schoolId))
          .orderBy(desc(payments.paidAt)),
        db
          .select()
          .from(expenses)
          .where(eq(expenses.schoolId, schoolId))
          .orderBy(desc(expenses.expenseDate)),
        db.select().from(students).where(eq(students.schoolId, schoolId)),
      ]);

      // Guardian / Student isolation for invoices & payments
      let filteredStudentIds: Set<number> | null = null;
      if (req.schoolRole === 'guardian') {
        const myGuards = await db
          .select()
          .from(guardians)
          .where(eq(guardians.schoolId, schoolId));
        const myIds = new Set(
          myGuards
            .filter((g) => g.userId === req.authUser!.id || g.email.toLowerCase() === req.authUser!.email)
            .map((g) => g.id),
        );
        const links = await db
          .select()
          .from(studentGuardians)
          .where(eq(studentGuardians.schoolId, schoolId));
        filteredStudentIds = new Set(
          links.filter((l) => myIds.has(l.guardianId)).map((l) => l.studentId),
        );
      } else if (req.schoolRole === 'student') {
        filteredStudentIds = new Set(
          stuRows.filter((s) => s.userId === req.authUser!.id).map((s) => s.id),
        );
      }

      const studentMap = new Map(stuRows.map((s) => [s.id, s]));
      const visibleInvoices = invoiceRows
        .filter((inv) => !filteredStudentIds || filteredStudentIds.has(inv.studentId))
        .map((inv) => ({
          ...inv,
          studentName: studentMap.get(inv.studentId)?.nameEn ?? '',
          studentCode: studentMap.get(inv.studentId)?.studentCode ?? '',
        }));

      const visiblePayments = paymentRows
        .filter((p) => !filteredStudentIds || filteredStudentIds.has(p.studentId))
        .map((p) => ({
          ...p,
          studentName: studentMap.get(p.studentId)?.nameEn ?? '',
          studentCode: studentMap.get(p.studentId)?.studentCode ?? '',
        }));

      const verifiedCollected = visiblePayments
        .filter((p) => p.verificationStatus === 'verified')
        .reduce((s, p) => s + p.amount, 0);
      const pendingVerification = visiblePayments
        .filter((p) => p.verificationStatus === 'pending')
        .reduce((s, p) => s + p.amount, 0);
      const totalOutstanding = visibleInvoices.reduce(
        (s, inv) => s + Math.max(0, inv.totalAmount - inv.paidAmount),
        0,
      );
      const totalExpenses = expenseRows.reduce((s, ex) => s + ex.amount, 0);

      res.json({
        feeTypes: feeTypeRows,
        invoices: visibleInvoices,
        payments: visiblePayments,
        expenses: req.schoolRole === 'guardian' || req.schoolRole === 'student' ? [] : expenseRows,
        summary: {
          verifiedCollected,
          pendingVerification,
          totalOutstanding,
          totalExpenses,
          netBalance: verifiedCollected - totalExpenses,
        },
      });
    } catch (error) {
      console.error('Finance overview error:', error);
      res.status(500).json({ error: 'Failed to load fee & accounting data.' });
    }
  },
);

schoolAcademicOpsRouter.post(
  '/schools/:schoolId/invoices',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin', 'accountant']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const { studentId, classId, monthLabel, dueDate, items, discountAmount, waiverAmount } =
        req.body ?? {};

      if (!monthLabel || !dueDate || !Array.isArray(items) || items.length === 0) {
        res.status(400).json({ error: 'monthLabel, dueDate, and fee items are required.' });
        return;
      }

      let targetStudentIds: number[] = [];
      if (studentId) {
        targetStudentIds = [Number(studentId)];
      } else if (classId) {
        const enrs = await db
          .select()
          .from(enrollments)
          .where(
            and(
              eq(enrollments.schoolId, schoolId),
              eq(enrollments.classId, Number(classId)),
              eq(enrollments.status, 'active'),
            ),
          );
        targetStudentIds = enrs.map((e) => e.studentId);
      }

      if (targetStudentIds.length === 0) {
        res.status(400).json({ error: 'No target active students found for invoice generation.' });
        return;
      }

      const subtotal = items.reduce((sum: number, it: { amount: number }) => sum + Number(it.amount || 0), 0);
      const disc = Number(discountAmount ?? 0);
      const waiv = Number(waiverAmount ?? 0);
      const totalAmount = Math.max(0, subtotal - disc - waiv);

      const createdInvoices = [];
      for (const sid of targetStudentIds) {
        const invNum = `INV-${Date.now().toString().slice(-6)}-${sid}`;
        const [inv] = await db
          .insert(invoices)
          .values({
            schoolId,
            invoiceNumber: invNum,
            studentId: sid,
            monthLabel: String(monthLabel),
            dueDate: String(dueDate),
            subtotal,
            discountAmount: disc,
            waiverAmount: waiv,
            lateFine: 0,
            totalAmount,
            paidAmount: 0,
            status: totalAmount === 0 ? 'paid' : 'unpaid',
          })
          .returning();

        for (const it of items) {
          await db.insert(invoiceItems).values({
            schoolId,
            invoiceId: inv.id,
            feeTypeId: it.feeTypeId ? Number(it.feeTypeId) : null,
            description: String(it.description || 'School Fee'),
            amount: Number(it.amount || 0),
          });
        }
        createdInvoices.push(inv);
      }

      res.status(201).json({ invoices: createdInvoices, count: createdInvoices.length });
    } catch (error) {
      console.error('Create invoice error:', error);
      res.status(500).json({ error: 'Failed to generate invoice(s).' });
    }
  },
);

schoolAcademicOpsRouter.patch(
  '/schools/:schoolId/invoices/:invoiceId/waiver',
  requireAuth,
  requireSchoolAccess(['principal', 'accountant']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const invoiceId = Number(req.params.invoiceId);
      const { waiverAmount, discountAmount, lateFine } = req.body ?? {};

      const [existing] = await db
        .select()
        .from(invoices)
        .where(and(eq(invoices.id, invoiceId), eq(invoices.schoolId, schoolId)));
      if (!existing) {
        res.status(404).json({ error: 'Invoice not found.' });
        return;
      }

      if (waiverAmount !== undefined && req.schoolRole !== 'principal') {
        res.status(403).json({ error: 'Only the Principal can approve fee waivers.' });
        return;
      }

      const nextWaiver = waiverAmount !== undefined ? Number(waiverAmount) : existing.waiverAmount;
      const nextDiscount =
        discountAmount !== undefined ? Number(discountAmount) : existing.discountAmount;
      const nextFine = lateFine !== undefined ? Number(lateFine) : existing.lateFine;
      const nextTotal = Math.max(0, existing.subtotal - nextDiscount - nextWaiver + nextFine);
      const nextStatus =
        existing.paidAmount >= nextTotal
          ? 'paid'
          : existing.paidAmount > 0
            ? 'partial'
            : 'unpaid';

      const [updated] = await db
        .update(invoices)
        .set({
          waiverAmount: nextWaiver,
          discountAmount: nextDiscount,
          lateFine: nextFine,
          totalAmount: nextTotal,
          status: nextStatus,
        })
        .where(eq(invoices.id, invoiceId))
        .returning();

      res.json({ invoice: updated });
    } catch (error) {
      console.error('Waiver update error:', error);
      res.status(500).json({ error: 'Failed to update invoice adjustments.' });
    }
  },
);

schoolAcademicOpsRouter.post(
  '/schools/:schoolId/payments',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin', 'accountant', 'guardian']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const { invoiceId, amount, method, transactionRef, notes } = req.body ?? {};
      const payAmount = Number(amount);

      if (!invoiceId || !Number.isFinite(payAmount) || payAmount <= 0) {
        res.status(400).json({ error: 'Valid invoiceId and positive payment amount are required.' });
        return;
      }

      const [invoice] = await db
        .select()
        .from(invoices)
        .where(and(eq(invoices.id, Number(invoiceId)), eq(invoices.schoolId, schoolId)));
      if (!invoice) {
        res.status(404).json({ error: 'Invoice not found.' });
        return;
      }

      const payMethod = String(method || 'cash');
      if ((payMethod === 'bkash_manual' || payMethod === 'nagad_manual') && !String(transactionRef || '').trim()) {
        res.status(400).json({
          error: 'Transaction Reference (TrxID) is mandatory for manual bKash/Nagad payments.',
        });
        return;
      }

      // Cash collected by staff is verified immediately; manual bKash/Nagad or guardian submission is pending verification!
      const isImmediateVerified =
        payMethod === 'cash' &&
        (req.schoolRole === 'accountant' || req.schoolRole === 'principal');

      const receiptNumber = `RCP-${Date.now().toString().slice(-7)}`;
      const [payment] = await db
        .insert(payments)
        .values({
          schoolId,
          invoiceId: invoice.id,
          studentId: invoice.studentId,
          receiptNumber,
          amount: payAmount,
          method: payMethod,
          transactionRef: String(transactionRef || '').trim(),
          verificationStatus: isImmediateVerified ? 'verified' : 'pending',
          collectedByUserId: req.authUser!.id,
          verifiedByUserId: isImmediateVerified ? req.authUser!.id : null,
          notes: String(notes || ''),
        })
        .returning();

      if (isImmediateVerified) {
        const newPaid = invoice.paidAmount + payAmount;
        const nextStatus = newPaid >= invoice.totalAmount ? 'paid' : 'partial';
        await db
          .update(invoices)
          .set({ paidAmount: newPaid, status: nextStatus })
          .where(eq(invoices.id, invoice.id));
      }

      res.status(201).json({
        payment,
        message: isImmediateVerified
          ? 'Payment recorded and verified.'
          : 'Manual payment recorded as Pending Verification. Invoice balance updates once verified by Accountant.',
      });
    } catch (error) {
      console.error('Payment record error:', error);
      res.status(500).json({ error: 'Failed to record payment.' });
    }
  },
);

schoolAcademicOpsRouter.patch(
  '/schools/:schoolId/payments/:paymentId/verify',
  requireAuth,
  requireSchoolAccess(['principal', 'accountant']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const paymentId = Number(req.params.paymentId);
      const { status } = req.body ?? {};
      if (status !== 'verified' && status !== 'rejected') {
        res.status(400).json({ error: 'Status must be verified or rejected.' });
        return;
      }

      const [payment] = await db
        .select()
        .from(payments)
        .where(and(eq(payments.id, paymentId), eq(payments.schoolId, schoolId)));
      if (!payment) {
        res.status(404).json({ error: 'Payment record not found.' });
        return;
      }
      if (payment.verificationStatus === status) {
        res.json({ payment });
        return;
      }

      const wasVerified = payment.verificationStatus === 'verified';
      const [updatedPayment] = await db
        .update(payments)
        .set({
          verificationStatus: status,
          verifiedByUserId: req.authUser!.id,
        })
        .where(eq(payments.id, paymentId))
        .returning();

      // Update invoice balance only when transitioning to verified
      if (status === 'verified' && !wasVerified) {
        const [inv] = await db
          .select()
          .from(invoices)
          .where(eq(invoices.id, payment.invoiceId));
        if (inv) {
          const nextPaid = inv.paidAmount + payment.amount;
          await db
            .update(invoices)
            .set({
              paidAmount: nextPaid,
              status: nextPaid >= inv.totalAmount ? 'paid' : 'partial',
            })
            .where(eq(invoices.id, inv.id));
        }
      }

      await writeAuditLog({
        schoolId,
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        action: `PAYMENT_${status.toUpperCase()}`,
        resourceType: 'payment',
        resourceId: paymentId,
        metadata: { amount: payment.amount, method: payment.method, ref: payment.transactionRef },
      });

      res.json({ payment: updatedPayment });
    } catch (error) {
      console.error('Verify payment error:', error);
      res.status(500).json({ error: 'Failed to verify payment.' });
    }
  },
);

schoolAcademicOpsRouter.post(
  '/schools/:schoolId/expenses',
  requireAuth,
  requireSchoolAccess(['principal', 'accountant']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const { title, category, amount, expenseDate, notes } = req.body ?? {};
      if (!title || !amount || !expenseDate) {
        res.status(400).json({ error: 'Expense title, amount, and date are required.' });
        return;
      }
      const [exp] = await db
        .insert(expenses)
        .values({
          schoolId,
          title: String(title),
          category: String(category || 'utilities'),
          amount: Number(amount),
          expenseDate: String(expenseDate),
          notes: String(notes || ''),
          recordedByUserId: req.authUser!.id,
        })
        .returning();
      res.status(201).json({ expense: exp });
    } catch (error) {
      console.error('Create expense error:', error);
      res.status(500).json({ error: 'Failed to record expense.' });
    }
  },
);

// ============================================================================
// 3. ROUTINE & TIMETABLE WITH CONFLICT DETECTION
// ============================================================================
schoolAcademicOpsRouter.get(
  '/schools/:schoolId/routines',
  requireAuth,
  requireSchoolAccess(),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const [routineRows, classRows, sectionRows, subjectRows, staffRows] = await Promise.all([
        db.select().from(routines).where(eq(routines.schoolId, schoolId)),
        db.select().from(classes).where(eq(classes.schoolId, schoolId)),
        db.select().from(sections).where(eq(sections.schoolId, schoolId)),
        db.select().from(subjects).where(eq(subjects.schoolId, schoolId)),
        db.select().from(staff).where(eq(staff.schoolId, schoolId)),
      ]);

      res.json({
        routines: routineRows.map((r) => ({
          ...r,
          className: classRows.find((c) => c.id === r.classId)?.name ?? '',
          sectionName: sectionRows.find((s) => s.id === r.sectionId)?.name ?? '',
          subjectName: subjectRows.find((sub) => sub.id === r.subjectId)?.name ?? '',
          teacherName: staffRows.find((st) => st.id === r.teacherStaffId)?.nameEn ?? '',
        })),
      });
    } catch (error) {
      console.error('Routine fetch error:', error);
      res.status(500).json({ error: 'Failed to load routines.' });
    }
  },
);

schoolAcademicOpsRouter.post(
  '/schools/:schoolId/routines',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const {
        classId,
        sectionId,
        dayOfWeek,
        periodNumber,
        startTime,
        endTime,
        subjectId,
        teacherStaffId,
        roomNumber,
        isBreak,
      } = req.body ?? {};

      if (!classId || !dayOfWeek || !periodNumber || !startTime || !endTime) {
        res.status(400).json({
          error: 'Class, day of week, period number, startTime, and endTime are required.',
        });
        return;
      }

      const existingSameSlot = await db
        .select()
        .from(routines)
        .where(
          and(
            eq(routines.schoolId, schoolId),
            eq(routines.dayOfWeek, String(dayOfWeek)),
            eq(routines.periodNumber, Number(periodNumber)),
          ),
        );

      // 1. Class + Section conflict
      const classConflict = existingSameSlot.find(
        (r) =>
          r.classId === Number(classId) &&
          (sectionId ? r.sectionId === Number(sectionId) : true),
      );
      if (classConflict) {
        res.status(409).json({
          error: `Conflict detected: This class & section already has a period scheduled on ${dayOfWeek} Period ${periodNumber}.`,
        });
        return;
      }

      if (!isBreak) {
        // 2. Teacher double-booking conflict
        if (teacherStaffId) {
          const teacherConflict = existingSameSlot.find(
            (r) => !r.isBreak && r.teacherStaffId === Number(teacherStaffId),
          );
          if (teacherConflict) {
            res.status(409).json({
              error: `Conflict detected: Assigned teacher is already scheduled in another class on ${dayOfWeek} Period ${periodNumber}.`,
            });
            return;
          }
        }

        // 3. Room double-booking conflict
        if (roomNumber) {
          const roomConflict = existingSameSlot.find(
            (r) => !r.isBreak && r.roomNumber.toLowerCase() === String(roomNumber).trim().toLowerCase(),
          );
          if (roomConflict) {
            res.status(409).json({
              error: `Conflict detected: Room ${roomNumber} is already allocated on ${dayOfWeek} Period ${periodNumber}.`,
            });
            return;
          }
        }
      }

      const [created] = await db
        .insert(routines)
        .values({
          schoolId,
          classId: Number(classId),
          sectionId: sectionId ? Number(sectionId) : null,
          dayOfWeek: String(dayOfWeek),
          periodNumber: Number(periodNumber),
          startTime: String(startTime),
          endTime: String(endTime),
          subjectId: subjectId && !isBreak ? Number(subjectId) : null,
          teacherStaffId: teacherStaffId && !isBreak ? Number(teacherStaffId) : null,
          roomNumber: String(roomNumber || '101').trim(),
          isBreak: Boolean(isBreak),
        })
        .returning();

      res.status(201).json({ routine: created });
    } catch (error) {
      console.error('Create routine error:', error);
      res.status(500).json({ error: 'Failed to schedule routine period.' });
    }
  },
);

schoolAcademicOpsRouter.delete(
  '/schools/:schoolId/routines/:routineId',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const routineId = Number(req.params.routineId);
      await db
        .delete(routines)
        .where(and(eq(routines.id, routineId), eq(routines.schoolId, schoolId)));
      res.json({ deleted: true });
    } catch (error) {
      console.error('Delete routine error:', error);
      res.status(500).json({ error: 'Failed to delete routine slot.' });
    }
  },
);

// ============================================================================
// 4. HOMEWORK & NOTICES (WITH SMS SEGMENT & COST ESTIMATOR)
// ============================================================================
schoolAcademicOpsRouter.get(
  '/schools/:schoolId/homework',
  requireAuth,
  requireSchoolAccess(),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const [hwRows, classRows, subRows] = await Promise.all([
        db
          .select()
          .from(homework)
          .where(eq(homework.schoolId, schoolId))
          .orderBy(desc(homework.createdAt)),
        db.select().from(classes).where(eq(classes.schoolId, schoolId)),
        db.select().from(subjects).where(eq(subjects.schoolId, schoolId)),
      ]);

      res.json({
        homework: hwRows.map((h) => ({
          ...h,
          className: classRows.find((c) => c.id === h.classId)?.name ?? '',
          subjectName: subRows.find((s) => s.id === h.subjectId)?.name ?? '',
        })),
      });
    } catch (error) {
      console.error('Homework fetch error:', error);
      res.status(500).json({ error: 'Failed to load homework.' });
    }
  },
);

schoolAcademicOpsRouter.post(
  '/schools/:schoolId/homework',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin', 'teacher']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const { classId, sectionId, subjectId, title, description, deadline, attachmentName } =
        req.body ?? {};
      if (!classId || !title || !description || !deadline) {
        res.status(400).json({ error: 'Class, title, description, and deadline are required.' });
        return;
      }

      const [created] = await db
        .insert(homework)
        .values({
          schoolId,
          classId: Number(classId),
          sectionId: sectionId ? Number(sectionId) : null,
          subjectId: subjectId ? Number(subjectId) : null,
          teacherUserId: req.authUser!.id,
          title: String(title),
          description: String(description),
          deadline: String(deadline),
          attachmentName: String(attachmentName || ''),
        })
        .returning();

      res.status(201).json({ homework: created });
    } catch (error) {
      console.error('Create homework error:', error);
      res.status(500).json({ error: 'Failed to publish homework.' });
    }
  },
);

schoolAcademicOpsRouter.get(
  '/schools/:schoolId/notices',
  requireAuth,
  requireSchoolAccess(),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const noticeRows = await db
        .select()
        .from(notices)
        .where(eq(notices.schoolId, schoolId))
        .orderBy(desc(notices.createdAt));

      const notifRows = await db
        .select()
        .from(notifications)
        .where(and(eq(notifications.schoolId, schoolId), eq(notifications.userId, req.authUser!.id)))
        .orderBy(desc(notifications.createdAt))
        .limit(20);

      res.json({ notices: noticeRows, notifications: notifRows });
    } catch (error) {
      console.error('Notices fetch error:', error);
      res.status(500).json({ error: 'Failed to load notices.' });
    }
  },
);

schoolAcademicOpsRouter.post(
  '/schools/:schoolId/notices/sms-estimate',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const { message, targetRole, targetClassId } = req.body ?? {};
      const [settings] = await db
        .select()
        .from(schoolSettings)
        .where(eq(schoolSettings.schoolId, schoolId));

      const activeStudents = await db
        .select()
        .from(students)
        .where(and(eq(students.schoolId, schoolId), eq(students.status, 'active')));
      const activeStaff = await db
        .select()
        .from(staff)
        .where(and(eq(staff.schoolId, schoolId), eq(staff.status, 'active')));

      let recipientCount = activeStudents.length;
      if (targetClassId) {
        const enrs = await db
          .select()
          .from(enrollments)
          .where(
            and(
              eq(enrollments.schoolId, schoolId),
              eq(enrollments.classId, Number(targetClassId)),
              eq(enrollments.status, 'active'),
            ),
          );
        recipientCount = enrs.length;
      } else if (targetRole === 'teacher') {
        recipientCount = activeStaff.length;
      } else if (targetRole === 'all') {
        recipientCount = activeStudents.length + activeStaff.length;
      }

      const costRate = Number(settings?.smsCostPerSegmentBdt ?? 0.35);
      const estimate = estimateSmsCost(String(message || ''), recipientCount, costRate);

      res.json({
        ...estimate,
        smsProviderConfigured: Boolean(settings?.smsEnabled && settings.smsProvider !== 'none'),
        smsProvider: settings?.smsProvider ?? 'none',
      });
    } catch (error) {
      console.error('SMS estimate error:', error);
      res.status(500).json({ error: 'Failed to calculate SMS estimate.' });
    }
  },
);

schoolAcademicOpsRouter.post(
  '/schools/:schoolId/notices',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const {
        title,
        titleBn,
        body,
        bodyBn,
        category,
        targetRole,
        targetClassId,
        isEmergency,
        sendSmsConfirmed,
      } = req.body ?? {};

      if (!title || !body) {
        res.status(400).json({ error: 'Notice title and body are required.' });
        return;
      }

      const [settings] = await db
        .select()
        .from(schoolSettings)
        .where(eq(schoolSettings.schoolId, schoolId));

      let smsStatusNote = 'In-app notice published.';
      let recipientCount = 0;
      let estimatedCost = 0;

      if (sendSmsConfirmed) {
        if (!settings?.smsEnabled || settings.smsProvider === 'none') {
          res.status(400).json({
            error:
              'Bulk SMS cannot be sent because no active SMS provider is configured in School Settings.',
          });
          return;
        }
        const stuCount = (
          await db
            .select({ id: students.id })
            .from(students)
            .where(and(eq(students.schoolId, schoolId), eq(students.status, 'active')))
        ).length;
        recipientCount = stuCount;
        const est = estimateSmsCost(
          String(bodyBn || body),
          stuCount,
          Number(settings.smsCostPerSegmentBdt || 0.35),
        );
        estimatedCost = est.estimatedCostBdt;
        smsStatusNote = `Published in-app and queued for configured SMS provider (${settings.smsProvider}) in safe testing mode.`;
      }

      const [created] = await db
        .insert(notices)
        .values({
          schoolId,
          title: String(title),
          titleBn: String(titleBn ?? ''),
          body: String(body),
          bodyBn: String(bodyBn ?? ''),
          category: String(category || 'general'),
          targetRole: String(targetRole || 'all'),
          targetClassId: targetClassId ? Number(targetClassId) : null,
          isEmergency: Boolean(isEmergency),
          smsEstimatedCostBdt: estimatedCost.toFixed(2),
          smsRecipientCount: recipientCount,
          publishedByUserId: req.authUser!.id,
        })
        .returning();

      res.status(201).json({ notice: created, message: smsStatusNote });
    } catch (error) {
      console.error('Publish notice error:', error);
      res.status(500).json({ error: 'Failed to publish notice.' });
    }
  },
);

// ============================================================================
// 5. STAFF, PAYROLL & RBAC ROLE MANAGEMENT
// ============================================================================
schoolAcademicOpsRouter.get(
  '/schools/:schoolId/staff',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin', 'accountant']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const [staffRows, payrollRows, roleRows, attRows] = await Promise.all([
        db.select().from(staff).where(eq(staff.schoolId, schoolId)).orderBy(staff.id),
        db
          .select()
          .from(payrollRecords)
          .where(eq(payrollRecords.schoolId, schoolId))
          .orderBy(desc(payrollRecords.createdAt)),
        db.select().from(userRoles).where(eq(userRoles.schoolId, schoolId)),
        db.select().from(staffAttendance).where(eq(staffAttendance.schoolId, schoolId)),
      ]);

      res.json({ staff: staffRows, payroll: payrollRows, userRoles: roleRows, staffAttendance: attRows });
    } catch (error) {
      console.error('Staff load error:', error);
      res.status(500).json({ error: 'Failed to load staff & payroll.' });
    }
  },
);

schoolAcademicOpsRouter.post(
  '/schools/:schoolId/staff',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const { nameEn, nameBn, roleType, designation, joiningDate, phone, email, baseSalary } =
        req.body ?? {};
      if (!nameEn || !joiningDate) {
        res.status(400).json({ error: 'Staff name and joining date are required.' });
        return;
      }
      const staffCode = `STF-${Date.now().toString().slice(-4)}`;
      const [created] = await db
        .insert(staff)
        .values({
          schoolId,
          staffCode,
          nameEn: String(nameEn),
          nameBn: String(nameBn ?? ''),
          roleType: roleType === 'employee' ? 'employee' : 'teacher',
          designation: String(designation || 'Assistant Teacher'),
          joiningDate: String(joiningDate),
          phone: String(phone ?? ''),
          email: String(email ?? '').toLowerCase(),
          baseSalary: Number(baseSalary ?? 18000),
          status: 'active',
        })
        .returning();

      res.status(201).json({ staff: created });
    } catch (error) {
      console.error('Create staff error:', error);
      res.status(500).json({ error: 'Failed to add staff member.' });
    }
  },
);

schoolAcademicOpsRouter.post(
  '/schools/:schoolId/payroll/generate',
  requireAuth,
  requireSchoolAccess(['principal', 'accountant']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const { monthLabel } = req.body ?? {};
      if (!monthLabel) {
        res.status(400).json({ error: 'monthLabel is required.' });
        return;
      }

      const activeStaff = await db
        .select()
        .from(staff)
        .where(and(eq(staff.schoolId, schoolId), eq(staff.status, 'active')));
      const existingPayroll = await db
        .select()
        .from(payrollRecords)
        .where(
          and(
            eq(payrollRecords.schoolId, schoolId),
            eq(payrollRecords.monthLabel, String(monthLabel)),
          ),
        );

      const alreadyPaidIds = new Set(existingPayroll.map((p) => p.staffId));
      const generated = [];

      for (const s of activeStaff) {
        if (alreadyPaidIds.has(s.id)) continue;
        const [rec] = await db
          .insert(payrollRecords)
          .values({
            schoolId,
            staffId: s.id,
            monthLabel: String(monthLabel),
            baseSalary: s.baseSalary,
            bonus: 0,
            deduction: 0,
            netSalary: s.baseSalary,
            paymentStatus: 'pending',
          })
          .returning();
        generated.push(rec);
      }

      res.status(201).json({ generatedCount: generated.length, records: generated });
    } catch (error) {
      console.error('Generate payroll error:', error);
      res.status(500).json({ error: 'Failed to generate monthly salary sheet.' });
    }
  },
);

schoolAcademicOpsRouter.patch(
  '/schools/:schoolId/payroll/:payrollId/pay',
  requireAuth,
  requireSchoolAccess(['principal', 'accountant']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const payrollId = Number(req.params.payrollId);
      const today = new Date().toISOString().slice(0, 10);

      const [updated] = await db
        .update(payrollRecords)
        .set({ paymentStatus: 'paid', paidAt: today })
        .where(and(eq(payrollRecords.id, payrollId), eq(payrollRecords.schoolId, schoolId)))
        .returning();

      res.json({ payroll: updated });
    } catch (error) {
      console.error('Pay salary error:', error);
      res.status(500).json({ error: 'Failed to mark salary as paid.' });
    }
  },
);

schoolAcademicOpsRouter.post(
  '/schools/:schoolId/users/roles',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const { email, role, assignedClassIds, assignedSubjectIds } = req.body ?? {};
      const allowed = ['principal', 'office_admin', 'accountant', 'teacher', 'guardian', 'student'];
      if (!email || !allowed.includes(role)) {
        res.status(400).json({ error: 'Valid email and role are required.' });
        return;
      }

      const [assigned] = await db
        .insert(userRoles)
        .values({
          email: String(email).toLowerCase().trim(),
          schoolId,
          role,
          assignedClassIdsJson: Array.isArray(assignedClassIds) ? assignedClassIds.map(Number) : [],
          assignedSubjectIdsJson: Array.isArray(assignedSubjectIds)
            ? assignedSubjectIds.map(Number)
            : [],
          isActive: true,
        })
        .onConflictDoUpdate({
          target: [userRoles.email, userRoles.schoolId, userRoles.role],
          set: {
            isActive: true,
            assignedClassIdsJson: Array.isArray(assignedClassIds)
              ? assignedClassIds.map(Number)
              : [],
            assignedSubjectIdsJson: Array.isArray(assignedSubjectIds)
              ? assignedSubjectIds.map(Number)
              : [],
          },
        })
        .returning();

      res.status(201).json({ userRole: assigned });
    } catch (error) {
      console.error('Assign role error:', error);
      res.status(500).json({ error: 'Failed to assign user role.' });
    }
  },
);

schoolAcademicOpsRouter.delete(
  '/schools/:schoolId/users/roles/:roleId',
  requireAuth,
  requireSchoolAccess(['principal']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const roleId = Number(req.params.roleId);
      await db
        .delete(userRoles)
        .where(
          and(
            eq(userRoles.id, roleId),
            eq(userRoles.schoolId, schoolId),
            ne(userRoles.userId, req.authUser!.id),
          ),
        );
      res.json({ deleted: true });
    } catch (error) {
      console.error('Remove role error:', error);
      res.status(500).json({ error: 'Failed to remove role.' });
    }
  },
);

// ============================================================================
// 6. DOCUMENTS & CERTIFICATES + KINDERGARTEN SAFETY & DAILY DIARY + AUDIT LOGS
// ============================================================================
schoolAcademicOpsRouter.get(
  '/schools/:schoolId/documents',
  requireAuth,
  requireSchoolAccess(),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const docs = await db
        .select()
        .from(documents)
        .where(eq(documents.schoolId, schoolId))
        .orderBy(desc(documents.issuedAt))
        .limit(50);
      res.json({ documents: docs });
    } catch (error) {
      console.error('Documents load error:', error);
      res.status(500).json({ error: 'Failed to load issued documents.' });
    }
  },
);

schoolAcademicOpsRouter.post(
  '/schools/:schoolId/documents',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const { studentId, staffId, docType, payload } = req.body ?? {};
      if (!docType) {
        res.status(400).json({ error: 'Document type is required.' });
        return;
      }

      const serialNumber = `DOC-${docType.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-6)}`;
      const [doc] = await db
        .insert(documents)
        .values({
          schoolId,
          studentId: studentId ? Number(studentId) : null,
          staffId: staffId ? Number(staffId) : null,
          docType: String(docType),
          serialNumber,
          payloadJson: payload ?? {},
        })
        .returning();

      res.status(201).json({ document: doc });
    } catch (error) {
      console.error('Issue document error:', error);
      res.status(500).json({ error: 'Failed to issue document.' });
    }
  },
);

schoolAcademicOpsRouter.get(
  '/schools/:schoolId/kindergarten',
  requireAuth,
  requireSchoolAccess(),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const [pickups, logs, diaries, stuRows] = await Promise.all([
        db.select().from(authorizedPickups).where(eq(authorizedPickups.schoolId, schoolId)),
        db
          .select()
          .from(pickupLogs)
          .where(eq(pickupLogs.schoolId, schoolId))
          .orderBy(desc(pickupLogs.loggedAt))
          .limit(30),
        db
          .select()
          .from(dailyDiaries)
          .where(eq(dailyDiaries.schoolId, schoolId))
          .orderBy(desc(dailyDiaries.diaryDate))
          .limit(30),
        db.select().from(students).where(eq(students.schoolId, schoolId)),
      ]);

      // Guardian isolation for diaries & pickup records
      let allowedIds: Set<number> | null = null;
      if (req.schoolRole === 'guardian') {
        const myGuards = await db
          .select()
          .from(guardians)
          .where(eq(guardians.schoolId, schoolId));
        const gIds = new Set(
          myGuards
            .filter((g) => g.userId === req.authUser!.id || g.email.toLowerCase() === req.authUser!.email)
            .map((g) => g.id),
        );
        const links = await db
          .select()
          .from(studentGuardians)
          .where(eq(studentGuardians.schoolId, schoolId));
        allowedIds = new Set(links.filter((l) => gIds.has(l.guardianId)).map((l) => l.studentId));
      }

      const stuMap = new Map(stuRows.map((s) => [s.id, s]));

      res.json({
        authorizedPickups: pickups
          .filter((p) => !allowedIds || allowedIds.has(p.studentId))
          .map((p) => ({ ...p, studentName: stuMap.get(p.studentId)?.nameEn ?? '' })),
        pickupLogs: logs
          .filter((l) => !allowedIds || allowedIds.has(l.studentId))
          .map((l) => ({ ...l, studentName: stuMap.get(l.studentId)?.nameEn ?? '' })),
        diaries: diaries
          .filter((d) => !allowedIds || allowedIds.has(d.studentId))
          .map((d) => ({ ...d, studentName: stuMap.get(d.studentId)?.nameEn ?? '' })),
      });
    } catch (error) {
      console.error('Kindergarten data error:', error);
      res.status(500).json({ error: 'Failed to load kindergarten safety & diary records.' });
    }
  },
);

schoolAcademicOpsRouter.post(
  '/schools/:schoolId/kindergarten/pickups',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin', 'teacher', 'guardian']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const { studentId, name, relationship, phone, nidLast4 } = req.body ?? {};
      if (!studentId || !name || !relationship || !phone) {
        res.status(400).json({ error: 'Student, pickup person name, relationship, and phone are required.' });
        return;
      }

      const [pickup] = await db
        .insert(authorizedPickups)
        .values({
          schoolId,
          studentId: Number(studentId),
          name: String(name),
          relationship: String(relationship),
          phone: String(phone),
          nidLast4: String(nidLast4 || ''),
          isAuthorized: true,
        })
        .returning();

      res.status(201).json({ pickup });
    } catch (error) {
      console.error('Add authorized pickup error:', error);
      res.status(500).json({ error: 'Failed to authorize pickup person.' });
    }
  },
);

schoolAcademicOpsRouter.post(
  '/schools/:schoolId/kindergarten/pickup-logs',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin', 'teacher']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const { studentId, pickupPersonId, pickupPersonName, actionType, notes } = req.body ?? {};
      if (!studentId || !pickupPersonName) {
        res.status(400).json({ error: 'Student and pickup person are required.' });
        return;
      }

      const [log] = await db
        .insert(pickupLogs)
        .values({
          schoolId,
          studentId: Number(studentId),
          pickupPersonId: pickupPersonId ? Number(pickupPersonId) : null,
          pickupPersonName: String(pickupPersonName),
          actionType: actionType === 'check_in' ? 'check_in' : 'check_out',
          verifiedByStaffName: req.authUser!.displayName,
          notes: String(notes || ''),
        })
        .returning();

      res.status(201).json({ pickupLog: log });
    } catch (error) {
      console.error('Pickup log error:', error);
      res.status(500).json({ error: 'Failed to record child check-out log.' });
    }
  },
);

schoolAcademicOpsRouter.post(
  '/schools/:schoolId/kindergarten/diaries',
  requireAuth,
  requireSchoolAccess(['principal', 'office_admin', 'teacher']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const {
        studentId,
        classId,
        diaryDate,
        activities,
        mealNotes,
        napNotes,
        teacherComments,
        photoCaption,
      } = req.body ?? {};
      if (!studentId || !activities) {
        res.status(400).json({ error: 'Student and daily activities are required.' });
        return;
      }

      const [diary] = await db
        .insert(dailyDiaries)
        .values({
          schoolId,
          studentId: Number(studentId),
          classId: classId ? Number(classId) : null,
          diaryDate: String(diaryDate || new Date().toISOString().slice(0, 10)),
          activities: String(activities),
          mealNotes: String(mealNotes || ''),
          napNotes: String(napNotes || ''),
          teacherComments: String(teacherComments || ''),
          photoCaption: String(photoCaption || ''),
          createdByUserId: req.authUser!.id,
        })
        .returning();

      res.status(201).json({ diary });
    } catch (error) {
      console.error('Create daily diary error:', error);
      res.status(500).json({ error: 'Failed to save student daily diary.' });
    }
  },
);

schoolAcademicOpsRouter.get(
  '/schools/:schoolId/audit-logs',
  requireAuth,
  requireSchoolAccess(['principal']),
  async (req: AuthRequest, res) => {
    try {
      const schoolId = req.schoolId!;
      const logs = await db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.schoolId, schoolId))
        .orderBy(desc(auditLogs.createdAt))
        .limit(50);
      res.json({ auditLogs: logs });
    } catch (error) {
      console.error('Audit log error:', error);
      res.status(500).json({ error: 'Failed to load audit logs.' });
    }
  },
);
