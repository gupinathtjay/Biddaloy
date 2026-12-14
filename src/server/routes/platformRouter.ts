import { Router } from 'express';
import { count, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  auditLogs,
  schools,
  students,
  subscriptionPlans,
  subscriptions,
  users,
} from '../../db/schema.ts';
import {
  type AuthRequest,
  requireAuth,
  requireSuperAdmin,
  writeAuditLog,
} from '../../middleware/auth.ts';
import {
  ensureSubscriptionPlansSeeded,
  provisionSampleBangladeshSchools,
  scaffoldSchoolDefaults,
} from '../seedService.ts';

export const platformRouter = Router();

// Current user profile & school memberships
platformRouter.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSubscriptionPlansSeeded();
    const authUser = req.authUser!;
    const plans = await db.select().from(subscriptionPlans).orderBy(subscriptionPlans.priceBdt);

    // Super admin sees school directory metadata (not student PII)
    const allSchools = authUser.isSuperAdmin
      ? await db.select().from(schools).orderBy(desc(schools.createdAt))
      : [];

    res.json({
      user: {
        id: authUser.id,
        uid: authUser.uid,
        email: authUser.email,
        displayName: authUser.displayName,
        isSuperAdmin: authUser.isSuperAdmin,
      },
      memberships: authUser.memberships,
      plans,
      platformSchools: allSchools,
    });
  } catch (error) {
    console.error('Error loading user session:', error);
    res.status(500).json({ error: 'Failed to load user profile.' });
  }
});

// Register a new school (available to authenticated users or Super Admin)
platformRouter.post('/schools', requireAuth, async (req: AuthRequest, res) => {
  try {
    const authUser = req.authUser!;
    const { name, nameBn, schoolType, eiin, address, phone, email, planCode } = req.body ?? {};

    if (!name || typeof name !== 'string' || name.trim().length < 3) {
      res.status(400).json({ error: 'School name (minimum 3 characters) is required.' });
      return;
    }

    const normalizedType =
      schoolType === 'kindergarten' || schoolType === 'high_school' || schoolType === 'combined'
        ? schoolType
        : 'combined';

    await ensureSubscriptionPlansSeeded();
    const plans = await db.select().from(subscriptionPlans);
    const chosenPlan = plans.find((p) => p.code === planCode) ?? plans[0];

    const schoolCode = `SCH-${Date.now().toString().slice(-6)}`;
    const [createdSchool] = await db
      .insert(schools)
      .values({
        code: schoolCode,
        name: name.trim(),
        nameBn: typeof nameBn === 'string' ? nameBn.trim() : '',
        schoolType: normalizedType,
        eiin: typeof eiin === 'string' ? eiin.trim() : '',
        address: typeof address === 'string' ? address.trim() : '',
        phone: typeof phone === 'string' ? phone.trim() : '',
        email: typeof email === 'string' ? email.trim() : authUser.email,
        status: 'active',
        subscriptionPlanId: chosenPlan?.id ?? null,
        subscriptionStatus: 'active',
        studentLimit: chosenPlan?.studentLimit ?? 300,
      })
      .returning();

    if (chosenPlan) {
      await db.insert(subscriptions).values({
        schoolId: createdSchool.id,
        planId: chosenPlan.id,
        status: 'active',
        startDate: new Date().toISOString().slice(0, 10),
        endDate: new Date(Date.now() + 365 * 86400 * 1000).toISOString().slice(0, 10),
        amountBdt: chosenPlan.priceBdt,
        paymentStatus: 'paid',
        paymentReference: 'INITIAL-PLAN',
      });
    }

    await scaffoldSchoolDefaults({
      schoolId: createdSchool.id,
      schoolType: normalizedType,
      ownerEmail: authUser.email,
      ownerUserId: authUser.id,
      ownerName: authUser.displayName,
    });

    await writeAuditLog({
      schoolId: createdSchool.id,
      actorUserId: authUser.id,
      actorEmail: authUser.email,
      action: 'SCHOOL_REGISTERED',
      resourceType: 'school',
      resourceId: createdSchool.id,
      metadata: { schoolType: normalizedType, name: createdSchool.name },
    });

    res.status(201).json({ school: createdSchool });
  } catch (error) {
    console.error('Error registering school:', error);
    res.status(500).json({ error: 'Failed to register school.' });
  }
});

// Super Admin: Platform-wide statistics (aggregate counts only, no student PII)
platformRouter.get('/platform/stats', requireAuth, requireSuperAdmin, async (_req, res) => {
  try {
    const schoolRows = await db.select().from(schools).orderBy(desc(schools.createdAt));
    const [studentTotal] = await db.select({ value: count() }).from(students);
    const [userTotal] = await db.select({ value: count() }).from(users);
    const subRows = await db.select().from(subscriptions).orderBy(desc(subscriptions.createdAt));
    const planRows = await db.select().from(subscriptionPlans).orderBy(subscriptionPlans.priceBdt);

    const activeSchools = schoolRows.filter((s) => s.status === 'active').length;
    const suspendedSchools = schoolRows.filter((s) => s.status === 'suspended').length;
    const mrrBdt = subRows
      .filter((s) => s.status === 'active' && s.paymentStatus === 'paid')
      .reduce((sum, s) => sum + s.amountBdt, 0);

    res.json({
      stats: {
        totalSchools: schoolRows.length,
        activeSchools,
        suspendedSchools,
        totalStudentsPlatform: Number(studentTotal?.value ?? 0),
        totalUsersPlatform: Number(userTotal?.value ?? 0),
        monthlySubscriptionRevenueBdt: mrrBdt,
      },
      schools: schoolRows,
      plans: planRows,
      subscriptions: subRows,
    });
  } catch (error) {
    console.error('Platform stats error:', error);
    res.status(500).json({ error: 'Failed to load platform statistics.' });
  }
});

// Super Admin: Populate real sample Kindergarten + High School institutions in PostgreSQL
platformRouter.post(
  '/platform/bootstrap-samples',
  requireAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const result = await provisionSampleBangladeshSchools(
        authUser.id,
        authUser.email,
        authUser.displayName,
      );

      await writeAuditLog({
        schoolId: null,
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        action: 'SAMPLE_SCHOOLS_PROVISIONED',
        resourceType: 'platform',
        metadata: { kgSchoolId: result.kgSchool.id, hsSchoolId: result.hsSchool.id },
      });

      res.status(201).json({
        message: 'Sample Kindergarten and High School institutions provisioned in PostgreSQL.',
        schools: [result.kgSchool, result.hsSchool],
      });
    } catch (error) {
      console.error('Bootstrap sample schools error:', error);
      res.status(500).json({ error: 'Failed to provision sample schools.' });
    }
  },
);

// Super Admin: Update school status (activate / suspend / deactivate) & student limit
platformRouter.patch(
  '/platform/schools/:schoolId',
  requireAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    try {
      const schoolId = Number(req.params.schoolId);
      const { status, studentLimit, subscriptionPlanId, subscriptionStatus } = req.body ?? {};

      const updates: Partial<typeof schools.$inferInsert> = {};
      if (status === 'active' || status === 'suspended' || status === 'inactive') {
        updates.status = status;
      }
      if (typeof studentLimit === 'number' && studentLimit > 0) {
        updates.studentLimit = studentLimit;
      }
      if (typeof subscriptionPlanId === 'number') {
        updates.subscriptionPlanId = subscriptionPlanId;
      }
      if (typeof subscriptionStatus === 'string') {
        updates.subscriptionStatus = subscriptionStatus;
      }

      const [updated] = await db
        .update(schools)
        .set(updates)
        .where(eq(schools.id, schoolId))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'School not found.' });
        return;
      }

      await writeAuditLog({
        schoolId,
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        action: 'SCHOOL_STATUS_UPDATED',
        resourceType: 'school',
        resourceId: schoolId,
        metadata: updates,
      });

      res.json({ school: updated });
    } catch (error) {
      console.error('Update school status error:', error);
      res.status(500).json({ error: 'Failed to update school.' });
    }
  },
);

// Super Admin: Manage configurable subscription plans (pricing never hardcoded)
platformRouter.post('/platform/plans', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const { code, name, nameBn, priceBdt, billingCycle, studentLimit, features } = req.body ?? {};
    if (!code || !name) {
      res.status(400).json({ error: 'Plan code and name are required.' });
      return;
    }

    const [plan] = await db
      .insert(subscriptionPlans)
      .values({
        code: String(code).toLowerCase().trim(),
        name: String(name).trim(),
        nameBn: String(nameBn ?? name).trim(),
        priceBdt: Number(priceBdt ?? 0),
        billingCycle: billingCycle === 'annual' ? 'annual' : 'monthly',
        studentLimit: Number(studentLimit ?? 500),
        featuresJson: Array.isArray(features) ? features : [],
        isActive: true,
      })
      .returning();

    res.status(201).json({ plan });
  } catch (error) {
    console.error('Create plan error:', error);
    res.status(500).json({ error: 'Failed to create subscription plan.' });
  }
});

platformRouter.patch(
  '/platform/plans/:planId',
  requireAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    try {
      const planId = Number(req.params.planId);
      const { name, nameBn, priceBdt, studentLimit, isActive, features } = req.body ?? {};
      const updates: Partial<typeof subscriptionPlans.$inferInsert> = {};
      if (typeof name === 'string') updates.name = name;
      if (typeof nameBn === 'string') updates.nameBn = nameBn;
      if (typeof priceBdt === 'number' && priceBdt >= 0) updates.priceBdt = priceBdt;
      if (typeof studentLimit === 'number' && studentLimit > 0) updates.studentLimit = studentLimit;
      if (typeof isActive === 'boolean') updates.isActive = isActive;
      if (Array.isArray(features)) updates.featuresJson = features;

      const [plan] = await db
        .update(subscriptionPlans)
        .set(updates)
        .where(eq(subscriptionPlans.id, planId))
        .returning();

      res.json({ plan });
    } catch (error) {
      console.error('Update plan error:', error);
      res.status(500).json({ error: 'Failed to update subscription plan.' });
    }
  },
);

// Super Admin: Record subscription billing payment
platformRouter.post(
  '/platform/subscriptions',
  requireAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    try {
      const { schoolId, planId, amountBdt, startDate, endDate, paymentStatus, paymentReference } =
        req.body ?? {};
      if (!schoolId || !planId) {
        res.status(400).json({ error: 'schoolId and planId are required.' });
        return;
      }

      const [sub] = await db
        .insert(subscriptions)
        .values({
          schoolId: Number(schoolId),
          planId: Number(planId),
          status: 'active',
          startDate: String(startDate || new Date().toISOString().slice(0, 10)),
          endDate: String(
            endDate || new Date(Date.now() + 365 * 86400 * 1000).toISOString().slice(0, 10),
          ),
          amountBdt: Number(amountBdt ?? 0),
          paymentStatus: String(paymentStatus || 'paid'),
          paymentReference: String(paymentReference || ''),
        })
        .returning();

      res.status(201).json({ subscription: sub });
    } catch (error) {
      console.error('Create subscription error:', error);
      res.status(500).json({ error: 'Failed to record subscription.' });
    }
  },
);

// Super Admin: Request authorized support session for a school (logged in audit_logs)
platformRouter.post(
  '/platform/support-access',
  requireAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    try {
      const { schoolId, reason } = req.body ?? {};
      if (!schoolId || typeof reason !== 'string' || reason.trim().length < 10) {
        res.status(400).json({
          error: 'An authorized support reason (at least 10 characters) is required to access school records.',
        });
        return;
      }

      await writeAuditLog({
        schoolId: Number(schoolId),
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        action: 'SUPER_ADMIN_SUPPORT_ACCESS',
        resourceType: 'school',
        resourceId: schoolId,
        reason: reason.trim(),
      });

      res.json({
        granted: true,
        schoolId: Number(schoolId),
        expiresInMinutes: 240,
      });
    } catch (error) {
      console.error('Support access log error:', error);
      res.status(500).json({ error: 'Failed to record support access authorization.' });
    }
  },
);

// Super Admin: Audit trail
platformRouter.get('/platform/audit-logs', requireAuth, requireSuperAdmin, async (_req, res) => {
  try {
    const logs = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(100);
    res.json({ auditLogs: logs });
  } catch (error) {
    console.error('Audit log fetch error:', error);
    res.status(500).json({ error: 'Failed to fetch audit logs.' });
  }
});
