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

export interface StudentRecord {
  id: number;
  schoolId: number;
  studentCode: string;
  nameEn: string;
  nameBn: string;
  dob: string;
  gender: string;
  bloodGroup: string;
  presentAddress: string;
  permanentAddress: string;
  previousSchool: string;
  fatherName: string;
  motherName: string;
  emergencyContact: string;
  medicalNotes: string;
  guardianConsent: boolean;
  status: string;
  createdAt: string;
  enrollment?: {
    id: number;
    classId: number;
    sectionId: number | null;
    rollNumber: number;
    academicGroup: string;
    className: string;
    classNameBn: string;
    sectionName: string;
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
