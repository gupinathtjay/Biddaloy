export interface StudentFieldChange {
  field: string;
  label: string;
  oldValue: string;
  newValue: string;
}

export interface StudentEditableSnapshot {
  nameEn: string;
  nameBn: string;
  dob: string;
  gender: string;
  bloodGroup: string;
  photoUrl: string;
  presentAddress: string;
  permanentAddress: string;
  fatherName: string;
  fatherPhone: string;
  fatherOccupation: string;
  motherName: string;
  motherPhone: string;
  motherOccupation: string;
  guardianName: string;
  guardianRelationship: string;
  guardianPhone: string;
  guardianEmail: string;
  emergencyContact: string;
  sessionId: string;
  sessionName?: string;
  classId: string;
  className?: string;
  sectionId: string;
  sectionName?: string;
  rollNumber: string;
  shiftId: string;
  shiftName?: string;
  academicGroup: string;
  previousSchool: string;
  admissionDate: string;
  status: string;
  medicalNotes: string;
  specialInstructions: string;
  guardianConsent: boolean;
}

const ALLOWED_ROLES_TO_EDIT = new Set(['principal', 'office_admin', 'super_admin_support']);

export function canRoleEditStudents(role: string | undefined | null): boolean {
  return Boolean(role && ALLOWED_ROLES_TO_EDIT.has(role));
}

export const ALLOWED_GENDERS = new Set(['male', 'female', 'other']);
export const ALLOWED_STATUSES = new Set(['active', 'pending', 'archived', 'transferred']);
export const ALLOWED_BLOOD_GROUPS = new Set(['', 'A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-']);
export const ALLOWED_ACADEMIC_GROUPS = new Set(['general', 'science', 'business_studies', 'humanities']);

const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i;
const MAX_PHOTO_DATA_URL_LENGTH = 2_000_000; // ~1.5 MB base64 payload

export function validateStudentPhotoUrl(raw: unknown): { valid: boolean; value: string; error?: string } {
  if (raw === undefined || raw === null) {
    return { valid: true, value: '' };
  }
  const value = String(raw).trim();
  if (!value) {
    return { valid: true, value: '' };
  }
  if (value.startsWith('data:')) {
    if (!SAFE_DATA_IMAGE_RE.test(value)) {
      return {
        valid: false,
        value: '',
        error: 'Student photograph must be a PNG, JPG, or WebP image.',
      };
    }
    if (value.length > MAX_PHOTO_DATA_URL_LENGTH) {
      return {
        valid: false,
        value: '',
        error: 'Student photograph is too large. Maximum allowed size is 1.5 MB.',
      };
    }
    return { valid: true, value };
  }

  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return { valid: true, value: parsed.toString() };
    }
  } catch {
    // Allow relative assets if previously stored locally like /images/...
    if (value.startsWith('/') && !value.startsWith('//')) {
      return { valid: true, value };
    }
  }

  return {
    valid: false,
    value: '',
    error: 'Invalid photograph format. Please upload a PNG, JPG, or WebP image.',
  };
}

export function validateStudentUpdatePayload(
  payload: Record<string, unknown>,
  options: { requireCoreFields?: boolean } = {},
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const { requireCoreFields = false } = options;

  if (requireCoreFields || 'nameEn' in payload) {
    const nameEn = String(payload.nameEn ?? '').trim();
    if (!nameEn) {
      errors.push('Student name (English) is required.');
    }
  }

  if (requireCoreFields || 'dob' in payload) {
    const dob = String(payload.dob ?? '').trim();
    if (!dob || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
      errors.push('Valid date of birth (YYYY-MM-DD) is required.');
    }
  }

  if (requireCoreFields || 'gender' in payload) {
    const gender = String(payload.gender ?? '').trim().toLowerCase();
    if (!ALLOWED_GENDERS.has(gender)) {
      errors.push('Gender must be male, female, or other.');
    }
  }

  if ('bloodGroup' in payload) {
    const bg = String(payload.bloodGroup ?? '').trim();
    if (!ALLOWED_BLOOD_GROUPS.has(bg)) {
      errors.push('Invalid blood group selection.');
    }
  }

  if ('status' in payload) {
    const status = String(payload.status ?? '').trim().toLowerCase();
    if (!ALLOWED_STATUSES.has(status)) {
      errors.push('Invalid student status.');
    }
  }

  if ('guardianEmail' in payload) {
    const email = String(payload.guardianEmail ?? '').trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push('Guardian email address format is invalid.');
    }
  }

  if ('rollNumber' in payload && payload.rollNumber !== '' && payload.rollNumber !== null && payload.rollNumber !== undefined) {
    const roll = Number(payload.rollNumber);
    if (!Number.isInteger(roll) || roll < 1 || roll > 9999) {
      errors.push('Roll number must be a positive whole number.');
    }
  }

  if ('classId' in payload && payload.classId !== undefined && payload.classId !== null && payload.classId !== '') {
    const cid = Number(payload.classId);
    if (!Number.isInteger(cid) || cid <= 0) {
      errors.push('Please select a valid class.');
    }
  }

  if ('photoUrl' in payload) {
    const photoCheck = validateStudentPhotoUrl(payload.photoUrl);
    if (!photoCheck.valid && photoCheck.error) {
      errors.push(photoCheck.error);
    }
  }

  if ('admissionDate' in payload) {
    const admDate = String(payload.admissionDate ?? '').trim();
    if (admDate && !/^\d{4}-\d{2}-\d{2}$/.test(admDate)) {
      errors.push('Admission date must be in YYYY-MM-DD format.');
    }
  }

  return { valid: errors.length === 0, errors };
}

function normalizeDisplay(val: string | boolean | undefined | null): string {
  if (typeof val === 'boolean') return val ? 'Verified' : 'Pending';
  return String(val ?? '').trim();
}

export function computeStudentFieldDiffs(
  before: StudentEditableSnapshot,
  after: StudentEditableSnapshot,
): StudentFieldChange[] {
  const fields: {
    key: keyof StudentEditableSnapshot;
    label: string;
    oldDisplay?: string;
    newDisplay?: string;
  }[] = [
    { key: 'nameEn', label: 'Student Name (English)' },
    { key: 'nameBn', label: 'Student Name (Bangla)' },
    { key: 'dob', label: 'Date of Birth' },
    { key: 'gender', label: 'Gender' },
    { key: 'bloodGroup', label: 'Blood Group' },
    {
      key: 'photoUrl',
      label: 'Student Photograph',
      oldDisplay: before.photoUrl ? '[Photo attached]' : 'None',
      newDisplay: after.photoUrl ? '[Photo updated]' : 'None',
    },
    { key: 'presentAddress', label: 'Present Address' },
    { key: 'permanentAddress', label: 'Permanent Address' },
    { key: 'fatherName', label: "Father's Name" },
    { key: 'fatherPhone', label: "Father's Phone" },
    { key: 'fatherOccupation', label: "Father's Occupation" },
    { key: 'motherName', label: "Mother's Name" },
    { key: 'motherPhone', label: "Mother's Phone" },
    { key: 'motherOccupation', label: "Mother's Occupation" },
    { key: 'guardianName', label: 'Guardian Name' },
    { key: 'guardianRelationship', label: 'Guardian Relationship' },
    { key: 'guardianPhone', label: 'Guardian Phone' },
    { key: 'guardianEmail', label: 'Guardian Email' },
    { key: 'emergencyContact', label: 'Emergency Contact' },
    {
      key: 'sessionId',
      label: 'Academic Session',
      oldDisplay: before.sessionName ?? before.sessionId,
      newDisplay: after.sessionName ?? after.sessionId,
    },
    {
      key: 'classId',
      label: 'Current Class',
      oldDisplay: before.className ?? before.classId,
      newDisplay: after.className ?? after.classId,
    },
    {
      key: 'sectionId',
      label: 'Section',
      oldDisplay: before.sectionName ?? (before.sectionId || 'Unassigned'),
      newDisplay: after.sectionName ?? (after.sectionId || 'Unassigned'),
    },
    { key: 'rollNumber', label: 'Roll Number' },
    {
      key: 'shiftId',
      label: 'Shift',
      oldDisplay: before.shiftName ?? (before.shiftId || 'Unassigned'),
      newDisplay: after.shiftName ?? (after.shiftId || 'Unassigned'),
    },
    { key: 'academicGroup', label: 'Academic Group' },
    { key: 'previousSchool', label: 'Previous School' },
    { key: 'admissionDate', label: 'Admission Date' },
    { key: 'status', label: 'Student Status' },
    { key: 'medicalNotes', label: 'Medical / Emergency Notes' },
    { key: 'specialInstructions', label: 'Special Instructions' },
    { key: 'guardianConsent', label: 'Guardian Consent Status' },
  ];

  const diffs: StudentFieldChange[] = [];
  for (const item of fields) {
    const rawOld = before[item.key];
    const rawNew = after[item.key];
    if (normalizeDisplay(rawOld) !== normalizeDisplay(rawNew)) {
      diffs.push({
        field: String(item.key),
        label: item.label,
        oldValue: item.oldDisplay !== undefined ? item.oldDisplay : normalizeDisplay(rawOld) || '—',
        newValue: item.newDisplay !== undefined ? item.newDisplay : normalizeDisplay(rawNew) || '—',
      });
    }
  }
  return diffs;
}
