import type { NextFunction, Request, Response } from 'express';
import { and, desc, eq, gte, isNull, or } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { auditLogs, schools, userRoles, users } from '../db/schema.ts';

export type SchoolRole =
  | 'principal'
  | 'office_admin'
  | 'accountant'
  | 'teacher'
  | 'guardian'
  | 'student';

export interface RoleMembership {
  id: number;
  schoolId: number;
  schoolName: string;
  schoolNameBn: string;
  schoolType: string;
  schoolStatus: string;
  role: SchoolRole;
  assignedClassIds: number[];
  assignedSubjectIds: number[];
}

export interface AuthenticatedUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  isSuperAdmin: boolean;
  memberships: RoleMembership[];
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
  schoolId?: number;
  schoolRole?: SchoolRole | 'super_admin_support';
  assignedClassIds?: number[];
  assignedSubjectIds?: number[];
}

// Simple in-memory rate limiter for API routes (per IP, 240 requests / minute)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function apiRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }
  bucket.count += 1;
  if (bucket.count > 240) {
    res.status(429).json({ error: 'Too many requests. Please slow down and try again.' });
    return;
  }
  next();
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const uid = decoded.uid;
    const email = (decoded.email ?? '').toLowerCase();
    const displayName = decoded.name ?? email.split('@')[0] ?? 'User';
    const avatarUrl = decoded.picture ?? '';

    if (!email) {
      res.status(401).json({ error: 'Authenticated account must include an email address.' });
      return;
    }

    // Check if any user exists yet — bootstrap first platform owner as Super Admin
    const existingUsers = await db.select({ id: users.id }).from(users).limit(1);
    const isFirstPlatformUser = existingUsers.length === 0;

    const [upsertedUser] = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName,
        avatarUrl,
        isSuperAdmin: isFirstPlatformUser,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName,
          avatarUrl,
        },
      })
      .returning();

    // Link pre-assigned roles matching email
    await db
      .update(userRoles)
      .set({ userId: upsertedUser.id })
      .where(and(eq(userRoles.email, email), isNull(userRoles.userId)));

    // Fetch active school role memberships
    const membershipRows = await db
      .select({
        id: userRoles.id,
        schoolId: userRoles.schoolId,
        role: userRoles.role,
        assignedClassIds: userRoles.assignedClassIdsJson,
        assignedSubjectIds: userRoles.assignedSubjectIdsJson,
        schoolName: schools.name,
        schoolNameBn: schools.nameBn,
        schoolType: schools.schoolType,
        schoolStatus: schools.status,
      })
      .from(userRoles)
      .innerJoin(schools, eq(userRoles.schoolId, schools.id))
      .where(
        and(
          eq(userRoles.isActive, true),
          or(eq(userRoles.userId, upsertedUser.id), eq(userRoles.email, email)),
        ),
      );

    req.authUser = {
      id: upsertedUser.id,
      uid: upsertedUser.uid,
      email: upsertedUser.email,
      displayName: upsertedUser.displayName,
      isSuperAdmin: upsertedUser.isSuperAdmin,
      memberships: membershipRows.map((row) => ({
        id: row.id,
        schoolId: row.schoolId,
        schoolName: row.schoolName,
        schoolNameBn: row.schoolNameBn,
        schoolType: row.schoolType,
        schoolStatus: row.schoolStatus,
        role: row.role as SchoolRole,
        assignedClassIds: row.assignedClassIds ?? [],
        assignedSubjectIds: row.assignedSubjectIds ?? [],
      })),
    };

    next();
  } catch (error) {
    console.error('Authentication error:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session token.' });
  }
};

export const requireSuperAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (!req.authUser?.isSuperAdmin) {
    res.status(403).json({ error: 'Forbidden: Super Administrator privileges required.' });
    return;
  }
  next();
};

export const requireSchoolAccess = (allowedRoles?: SchoolRole[]) => {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    const authUser = req.authUser;
    if (!authUser) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    const rawSchoolId = req.params.schoolId || req.headers['x-school-id'];
    const schoolId = Number(rawSchoolId);
    if (!Number.isInteger(schoolId) || schoolId <= 0) {
      res.status(400).json({ error: 'Valid school context is required.' });
      return;
    }

    const requestedRoleHeader = String(req.headers['x-school-role'] || '').trim();
    const userSchoolRoles = authUser.memberships.filter((m) => m.schoolId === schoolId);

    // Pick specific requested role if user holds multiple roles in the same school
    let matchedMembership = requestedRoleHeader
      ? userSchoolRoles.find((m) => m.role === requestedRoleHeader)
      : userSchoolRoles[0];

    if (matchedMembership) {
      if (matchedMembership.schoolStatus === 'suspended' && matchedMembership.role !== 'principal') {
        res.status(403).json({
          error: 'This school subscription is currently suspended. Contact administration.',
        });
        return;
      }
      if (allowedRoles && !allowedRoles.includes(matchedMembership.role)) {
        res.status(403).json({
          error: `Access denied for role "${matchedMembership.role}" on this resource.`,
        });
        return;
      }
      req.schoolId = schoolId;
      req.schoolRole = matchedMembership.role;
      req.assignedClassIds = matchedMembership.assignedClassIds;
      req.assignedSubjectIds = matchedMembership.assignedSubjectIds;
      next();
      return;
    }

    // Super Admin support access check: requires audited support session within last 4 hours
    if (authUser.isSuperAdmin) {
      const fourHoursAgo = new Date(Date.now() - 4 * 60 * 60 * 1000);
      const recentSupportAudit = await db
        .select({ id: auditLogs.id })
        .from(auditLogs)
        .where(
          and(
            eq(auditLogs.schoolId, schoolId),
            eq(auditLogs.actorUserId, authUser.id),
            eq(auditLogs.action, 'SUPER_ADMIN_SUPPORT_ACCESS'),
            gte(auditLogs.createdAt, fourHoursAgo),
          ),
        )
        .orderBy(desc(auditLogs.createdAt))
        .limit(1);

      if (recentSupportAudit.length === 0) {
        res.status(403).json({
          error:
            'Super Admin access to school student records requires an authorized support reason logged in the audit trail.',
          code: 'SUPPORT_REASON_REQUIRED',
        });
        return;
      }

      req.schoolId = schoolId;
      req.schoolRole = 'super_admin_support';
      req.assignedClassIds = [];
      req.assignedSubjectIds = [];
      next();
      return;
    }

    res.status(403).json({ error: 'Tenant isolation check failed: You do not belong to this school.' });
  };
};

export async function writeAuditLog(params: {
  schoolId: number | null;
  actorUserId: number;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId?: string | number;
  reason?: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    await db.insert(auditLogs).values({
      schoolId: params.schoolId,
      actorUserId: params.actorUserId,
      actorEmail: params.actorEmail,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId !== undefined ? String(params.resourceId) : '',
      reason: params.reason ?? '',
      metadataJson: params.metadata ?? {},
    });
  } catch (error) {
    console.error('Failed to write audit log:', error);
  }
}
