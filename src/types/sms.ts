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
  schoolType: 'kindergarten' | 'high_school' | 'combined' | string;
  schoolStatus: string;
  role: SchoolRole;
  assignedClassIds: number[];
  assignedSubjectIds: number[];
}

export interface SessionUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  isSuperAdmin: boolean;
}

export interface SubscriptionPlan {
  id: number;
  code: string;
  name: string;
  nameBn: string;
  priceBdt: number;
  billingCycle: string;
  studentLimit: number;
  featuresJson: string[];
  isActive: boolean;
}

export interface SchoolRecord {
  id: number;
  code: string;
  name: string;
  nameBn: string;
  schoolType: string;
  eiin: string;
  address: string;
  phone: string;
  email: string;
  status: string;
  subscriptionPlanId: number | null;
  subscriptionStatus: string;
  studentLimit: number;
  createdAt: string;
}

export interface AcademicSession {
  id: number;
  schoolId: number;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
}

export interface SchoolClass {
  id: number;
  schoolId: number;
  name: string;
  nameBn: string;
  levelOrder: number;
  category: string;
  hasGroups: boolean;
}

export interface SchoolSection {
  id: number;
  schoolId: number;
  classId: number;
  shiftId: number | null;
  name: string;
  capacity: number;
  roomNumber: string;
}

export interface SchoolSubject {
  id: number;
  schoolId: number;
  classId: number;
  name: string;
  nameBn: string;
  code: string;
  groupName: string;
  subjectType: string;
  fullMarks: number;
  passMarks: number;
}

export interface SchoolShift {
  id: number;
  schoolId: number;
  name: string;
  nameBn: string;
  startTime: string;
  endTime: string;
}

export interface StudentGuardianInfo {
  id: number;
  nameEn: string;
  phone: string;
  email: string;
  address?: string;
  occupation?: string;
  relationship: string;
  isPrimary?: boolean;
  isEmergency?: boolean;
}

export interface StudentUpdateHistoryEntry {
  id: number;
  schoolId: number;
  studentId: number;
  modifiedByUserId: number | null;
  modifiedByName: string;
  modifiedByEmail: string;
  modifiedByRole: string;
  changesJson: {
    field: string;
    label: string;
    oldValue: string;
    newValue: string;
  }[];
  createdAt: string;
}

export interface StudentRecord {
  id: number;
  schoolId: number;
  studentCode: string;
  nameEn: string;
  nameBn: string;
  dob: string;
  gender: string;
  bloodGroup: string;
  photoUrl: string;
  presentAddress: string;
  permanentAddress: string;
  previousSchool: string;
  admissionDate: string;
  fatherName: string;
  fatherPhone: string;
  fatherOccupation: string;
  motherName: string;
  motherPhone: string;
  motherOccupation: string;
  emergencyContact: string;
  medicalNotes: string;
  specialInstructions: string;
  guardianConsent: boolean;
  consentTimestamp?: string;
  status: string;
  updatedByUserId?: number | null;
  updatedByName?: string;
  updatedAt?: string;
  createdAt: string;
  primaryGuardian?: {
    id: number;
    nameEn: string;
    phone: string;
    email: string;
    relationship: string;
  } | null;
  enrollment?: {
    id: number;
    sessionId: number;
    sessionName?: string;
    classId: number;
    sectionId: number | null;
    shiftId: number | null;
    rollNumber: number;
    academicGroup: string;
    className: string;
    classNameBn: string;
    sectionName: string;
    shiftName?: string;
  } | null;
}

export interface StaffRecord {
  id: number;
  schoolId: number;
  staffCode: string;
  nameEn: string;
  nameBn: string;
  roleType: string;
  designation: string;
  joiningDate: string;
  phone: string;
  email: string;
  baseSalary: number;
  status: string;
}
