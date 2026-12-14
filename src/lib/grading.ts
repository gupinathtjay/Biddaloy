export interface GradingRule {
  minMarks: number;
  maxMarks: number;
  grade: string;
  gpa: number;
}

export const DEFAULT_NCTB_GRADING_RULES: GradingRule[] = [
  { minMarks: 80, maxMarks: 100, grade: 'A+', gpa: 5.0 },
  { minMarks: 70, maxMarks: 79, grade: 'A', gpa: 4.0 },
  { minMarks: 60, maxMarks: 69, grade: 'A-', gpa: 3.5 },
  { minMarks: 50, maxMarks: 59, grade: 'B', gpa: 3.0 },
  { minMarks: 40, maxMarks: 49, grade: 'C', gpa: 2.0 },
  { minMarks: 33, maxMarks: 39, grade: 'D', gpa: 1.0 },
  { minMarks: 0, maxMarks: 32, grade: 'F', gpa: 0.0 },
];

export function computeSubjectGrade(
  obtainedTotal: number,
  fullMarks: number,
  passMarks: number,
  rules: GradingRule[] = DEFAULT_NCTB_GRADING_RULES,
): { letterGrade: string; gpa: number; passed: boolean } {
  if (fullMarks <= 0) {
    return { letterGrade: 'F', gpa: 0, passed: false };
  }
  if (obtainedTotal < passMarks) {
    return { letterGrade: 'F', gpa: 0, passed: false };
  }
  const percentage = Math.min(100, Math.max(0, Math.round((obtainedTotal / fullMarks) * 100)));
  const sorted = [...rules].sort((a, b) => b.minMarks - a.minMarks);
  const matched = sorted.find((r) => percentage >= r.minMarks && percentage <= r.maxMarks);
  if (!matched) {
    return { letterGrade: 'F', gpa: 0, passed: false };
  }
  return {
    letterGrade: matched.grade,
    gpa: matched.gpa,
    passed: matched.gpa > 0,
  };
}

export interface SubjectMarkInput {
  subjectId: number;
  subjectName: string;
  totalMarks: number;
  fullMarks: number;
  gpa: number;
  letterGrade: string;
  isFourthSubject: boolean;
}

export interface StudentResultSummary {
  totalMarks: number;
  totalFullMarks: number;
  gpaWithoutFourth: number;
  fourthSubjectBonus: number;
  finalGpa: number;
  finalGrade: string;
  passedAllCompulsory: boolean;
}

export function calculateStudentGpaWithFourthSubject(
  subjectMarks: SubjectMarkInput[],
  fourthSubjectThreshold = 2.0,
  rules: GradingRule[] = DEFAULT_NCTB_GRADING_RULES,
): StudentResultSummary {
  const compulsory = subjectMarks.filter((m) => !m.isFourthSubject);
  const fourth = subjectMarks.find((m) => m.isFourthSubject);

  const totalMarks = subjectMarks.reduce((acc, m) => acc + m.totalMarks, 0);
  const totalFullMarks = subjectMarks.reduce((acc, m) => acc + m.fullMarks, 0);

  if (compulsory.length === 0) {
    return {
      totalMarks,
      totalFullMarks,
      gpaWithoutFourth: 0,
      fourthSubjectBonus: 0,
      finalGpa: 0,
      finalGrade: 'F',
      passedAllCompulsory: false,
    };
  }

  const passedAllCompulsory = compulsory.every((m) => m.gpa > 0);
  if (!passedAllCompulsory) {
    return {
      totalMarks,
      totalFullMarks,
      gpaWithoutFourth: 0,
      fourthSubjectBonus: 0,
      finalGpa: 0,
      finalGrade: 'F',
      passedAllCompulsory: false,
    };
  }

  const compulsorySum = compulsory.reduce((acc, m) => acc + m.gpa, 0);
  const gpaWithoutFourth = Number((compulsorySum / compulsory.length).toFixed(2));

  let fourthSubjectBonus = 0;
  if (fourth && fourth.gpa > fourthSubjectThreshold) {
    fourthSubjectBonus = Number((fourth.gpa - fourthSubjectThreshold).toFixed(2));
  }

  const finalGpa = Number(
    Math.min(5.0, (compulsorySum + fourthSubjectBonus) / compulsory.length).toFixed(2),
  );

  // Determine overall letter grade from finalGpa
  let finalGrade = 'F';
  if (finalGpa >= 5.0) finalGrade = 'A+';
  else if (finalGpa >= 4.0) finalGrade = 'A';
  else if (finalGpa >= 3.5) finalGrade = 'A-';
  else if (finalGpa >= 3.0) finalGrade = 'B';
  else if (finalGpa >= 2.0) finalGrade = 'C';
  else if (finalGpa >= 1.0) finalGrade = 'D';
  else if (rules.length === 0) finalGrade = 'F';

  return {
    totalMarks,
    totalFullMarks,
    gpaWithoutFourth,
    fourthSubjectBonus,
    finalGpa,
    finalGrade,
    passedAllCompulsory: true,
  };
}

export function estimateSmsCost(message: string, recipientCount: number, costPerSegmentBdt = 0.35) {
  const hasBanglaOrUnicode = /[^\x00-\x7F]/.test(message);
  const singleLimit = hasBanglaOrUnicode ? 70 : 160;
  const multiLimit = hasBanglaOrUnicode ? 67 : 153;
  const len = message.length;
  const segmentsPerRecipient = len === 0 ? 0 : len <= singleLimit ? 1 : Math.ceil(len / multiLimit);
  const totalSegments = segmentsPerRecipient * recipientCount;
  const estimatedCostBdt = Number((totalSegments * costPerSegmentBdt).toFixed(2));
  return {
    language: hasBanglaOrUnicode ? 'Bangla / Unicode (UCS-2)' : 'English (GSM-7)',
    segmentsPerRecipient,
    totalSegments,
    recipientCount,
    estimatedCostBdt,
  };
}
