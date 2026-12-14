import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateStudentGpaWithFourthSubject,
  computeSubjectGrade,
  DEFAULT_NCTB_GRADING_RULES,
  estimateSmsCost,
} from '../src/lib/grading.ts';

test('NCTB Grading Scale computes A+ through F accurately', () => {
  assert.deepEqual(computeSubjectGrade(85, 100, 33, DEFAULT_NCTB_GRADING_RULES), {
    letterGrade: 'A+',
    gpa: 5.0,
    passed: true,
  });
  assert.deepEqual(computeSubjectGrade(72, 100, 33, DEFAULT_NCTB_GRADING_RULES), {
    letterGrade: 'A',
    gpa: 4.0,
    passed: true,
  });
  assert.deepEqual(computeSubjectGrade(32, 100, 33, DEFAULT_NCTB_GRADING_RULES), {
    letterGrade: 'F',
    gpa: 0.0,
    passed: false,
  });
});

test('Fourth-subject GPA bonus adds (4th GPA - 2.00) divided by compulsory subjects, capped at 5.00', () => {
  const summary = calculateStudentGpaWithFourthSubject(
    [
      { subjectId: 1, subjectName: 'Bangla', totalMarks: 75, fullMarks: 100, gpa: 4.0, letterGrade: 'A', isFourthSubject: false },
      { subjectId: 2, subjectName: 'English', totalMarks: 74, fullMarks: 100, gpa: 4.0, letterGrade: 'A', isFourthSubject: false },
      { subjectId: 3, subjectName: 'Math', totalMarks: 72, fullMarks: 100, gpa: 4.0, letterGrade: 'A', isFourthSubject: false },
      { subjectId: 4, subjectName: 'Physics', totalMarks: 71, fullMarks: 100, gpa: 4.0, letterGrade: 'A', isFourthSubject: false },
      { subjectId: 5, subjectName: 'Chemistry', totalMarks: 70, fullMarks: 100, gpa: 4.0, letterGrade: 'A', isFourthSubject: false },
      { subjectId: 6, subjectName: 'Higher Math', totalMarks: 88, fullMarks: 100, gpa: 5.0, letterGrade: 'A+', isFourthSubject: true },
    ],
    2.0,
    DEFAULT_NCTB_GRADING_RULES,
  );

  assert.equal(summary.passedAllCompulsory, true);
  assert.equal(summary.gpaWithoutFourth, 4.0);
  assert.equal(summary.fourthSubjectBonus, 3.0);
  // (20 + 3) / 5 = 4.60
  assert.equal(summary.finalGpa, 4.6);
  assert.equal(summary.finalGrade, 'A');
});

test('Failing any compulsory subject results in overall GPA 0.00 (F) even with A+ in 4th subject', () => {
  const summary = calculateStudentGpaWithFourthSubject(
    [
      { subjectId: 1, subjectName: 'Bangla', totalMarks: 85, fullMarks: 100, gpa: 5.0, letterGrade: 'A+', isFourthSubject: false },
      { subjectId: 2, subjectName: 'Math', totalMarks: 28, fullMarks: 100, gpa: 0.0, letterGrade: 'F', isFourthSubject: false },
      { subjectId: 3, subjectName: 'Higher Math', totalMarks: 90, fullMarks: 100, gpa: 5.0, letterGrade: 'A+', isFourthSubject: true },
    ],
    2.0,
    DEFAULT_NCTB_GRADING_RULES,
  );

  assert.equal(summary.passedAllCompulsory, false);
  assert.equal(summary.finalGpa, 0);
  assert.equal(summary.finalGrade, 'F');
});

test('Bangla Unicode vs English GSM-7 SMS segment & BDT cost estimation', () => {
  const en = estimateSmsCost('School closes tomorrow due to rain.', 100, 0.35);
  assert.equal(en.segmentsPerRecipient, 1);
  assert.equal(en.estimatedCostBdt, 35);

  const bn = estimateSmsCost('আগামীকাল অনিবার্য কারণবশত বিদ্যালয়ের সকল শ্রেণি কার্যক্রম বন্ধ থাকবে। ধন্যবাদ।', 100, 0.35);
  assert.equal(bn.language, 'Bangla / Unicode (UCS-2)');
  assert.equal(bn.segmentsPerRecipient, 2);
  assert.equal(bn.estimatedCostBdt, 70);
});
