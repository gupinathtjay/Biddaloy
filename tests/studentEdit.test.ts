import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canRoleEditStudents,
  computeStudentFieldDiffs,
  type StudentEditableSnapshot,
  validateStudentPhotoUrl,
  validateStudentUpdatePayload,
} from '../src/lib/studentUpdate.ts';
import { students, studentUpdateHistory } from '../src/db/schema.ts';

function makeSnapshot(overrides: Partial<StudentEditableSnapshot> = {}): StudentEditableSnapshot {
  return {
    nameEn: 'Sukdeb Talukdar',
    nameBn: 'সুকদেব তালুকদার',
    dob: '2017-03-10',
    gender: 'male',
    bloodGroup: 'O+',
    photoUrl: '',
    presentAddress: 'Dhanmondi, Dhaka',
    permanentAddress: 'Sylhet Sadar',
    fatherName: 'Sanjoy Talukdar',
    fatherPhone: '01711-000111',
    fatherOccupation: 'Engineer',
    motherName: 'Mita Talukdar',
    motherPhone: '01811-000222',
    motherOccupation: 'Teacher',
    guardianName: 'Sanjoy Talukdar',
    guardianRelationship: 'Father',
    guardianPhone: '01711-000111',
    guardianEmail: 'sanjoy@example.com',
    emergencyContact: '01711-000111',
    sessionId: '1',
    sessionName: '2026',
    classId: '6',
    className: 'Class 3',
    sectionId: '6',
    sectionName: 'A',
    rollNumber: '12',
    shiftId: '1',
    shiftName: 'Morning',
    academicGroup: 'general',
    previousSchool: '',
    admissionDate: '2026-01-10',
    status: 'active',
    medicalNotes: '',
    specialInstructions: '',
    guardianConsent: true,
    ...overrides,
  };
}

test('RBAC: only principal, office_admin, and audited super_admin_support can edit students', () => {
  assert.equal(canRoleEditStudents('principal'), true);
  assert.equal(canRoleEditStudents('office_admin'), true);
  assert.equal(canRoleEditStudents('super_admin_support'), true);

  assert.equal(canRoleEditStudents('teacher'), false);
  assert.equal(canRoleEditStudents('accountant'), false);
  assert.equal(canRoleEditStudents('guardian'), false);
  assert.equal(canRoleEditStudents('student'), false);
  assert.equal(canRoleEditStudents(undefined), false);
  assert.equal(canRoleEditStudents(''), false);
});

test('Validation: enforces required fields on full PUT and validates optional formats cleanly', () => {
  const valid = validateStudentUpdatePayload(
    {
      nameEn: 'Sukdeb Talukdar',
      nameBn: 'সুকদেব তালুকদার',
      dob: '2017-03-10',
      gender: 'male',
      bloodGroup: 'O+',
      guardianEmail: 'parent@gmail.com',
      rollNumber: 5,
      classId: 3,
      admissionDate: '2026-01-15',
      status: 'active',
    },
    { requireCoreFields: true },
  );
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.errors, []);

  const invalid = validateStudentUpdatePayload(
    {
      nameEn: '   ',
      dob: '10-03-2017',
      gender: 'unknown',
      guardianEmail: 'not-an-email',
      rollNumber: -2,
    },
    { requireCoreFields: true },
  );
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.length >= 4);
});

test('Photo Validation: accepts PNG/JPG/WebP base64 and HTTPS URLs, blocks SVG/XSS schemes', () => {
  assert.equal(validateStudentPhotoUrl('').valid, true);
  assert.equal(
    validateStudentPhotoUrl('data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/').valid,
    true,
  );
  assert.equal(
    validateStudentPhotoUrl('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB').valid,
    true,
  );
  assert.equal(validateStudentPhotoUrl('https://cdn.biddaloy.edu.bd/photo.jpg').valid, true);

  assert.equal(validateStudentPhotoUrl('javascript:alert(1)').valid, false);
  assert.equal(validateStudentPhotoUrl('data:image/svg+xml;base64,PHN2Zz4=').valid, false);
  assert.equal(validateStudentPhotoUrl('data:text/html;base64,PHNjcmlwdD4=').valid, false);
  assert.equal(
    validateStudentPhotoUrl(`data:image/jpeg;base64,${'A'.repeat(2_100_000)}`).valid,
    false,
  );
});

test('Field Diff Audit: records accurate previous and new values across Personal, Guardian, Academic & Notes', () => {
  const before = makeSnapshot();
  const after = makeSnapshot({
    nameEn: 'Sukdeb Talukdar Updated',
    bloodGroup: 'AB+',
    fatherPhone: '01799-887766',
    guardianPhone: '01799-887766',
    classId: '7',
    className: 'Class 4',
    rollNumber: '4',
    medicalNotes: 'Mild dust allergy',
    photoUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
  });

  const diffs = computeStudentFieldDiffs(before, after);
  const byField = new Map(diffs.map((d) => [d.field, d]));

  assert.equal(diffs.length, 8);
  assert.equal(byField.get('nameEn')?.oldValue, 'Sukdeb Talukdar');
  assert.equal(byField.get('nameEn')?.newValue, 'Sukdeb Talukdar Updated');
  assert.equal(byField.get('bloodGroup')?.oldValue, 'O+');
  assert.equal(byField.get('bloodGroup')?.newValue, 'AB+');
  assert.equal(byField.get('fatherPhone')?.oldValue, '01711-000111');
  assert.equal(byField.get('fatherPhone')?.newValue, '01799-887766');
  assert.equal(byField.get('guardianPhone')?.newValue, '01799-887766');
  assert.equal(byField.get('classId')?.oldValue, 'Class 3');
  assert.equal(byField.get('classId')?.newValue, 'Class 4');
  assert.equal(byField.get('rollNumber')?.oldValue, '12');
  assert.equal(byField.get('rollNumber')?.newValue, '4');
  assert.equal(byField.get('medicalNotes')?.oldValue, '—');
  assert.equal(byField.get('medicalNotes')?.newValue, 'Mild dust allergy');
  assert.equal(byField.get('photoUrl')?.oldValue, 'None');
  assert.equal(byField.get('photoUrl')?.newValue, '[Photo updated]');
});

test('Field Diff Audit: returns zero diffs when no values actually changed', () => {
  const before = makeSnapshot();
  const after = makeSnapshot({ nameEn: '  Sukdeb Talukdar  ' });
  const diffs = computeStudentFieldDiffs(before, after);
  assert.equal(diffs.length, 0);
});

test('Schema Integrity: students & student_update_history include all required upgrade columns', () => {
  assert.ok('fatherPhone' in students);
  assert.ok('fatherOccupation' in students);
  assert.ok('motherPhone' in students);
  assert.ok('motherOccupation' in students);
  assert.ok('admissionDate' in students);
  assert.ok('specialInstructions' in students);
  assert.ok('updatedAt' in students);
  assert.ok('updatedByUserId' in students);

  assert.ok('studentId' in studentUpdateHistory);
  assert.ok('modifiedByUserId' in studentUpdateHistory);
  assert.ok('modifiedByRole' in studentUpdateHistory);
  assert.ok('changesJson' in studentUpdateHistory);
});
