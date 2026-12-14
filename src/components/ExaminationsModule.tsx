import React, { useCallback, useEffect, useState } from 'react';
import { Award, CheckCircle2, Lock, Plus, Printer } from 'lucide-react';
import { schoolFetch } from '../lib/firebase.ts';
import { type Language, TRANSLATIONS } from '../lib/i18n.ts';
import type { SchoolClass, SchoolSubject, StudentRecord } from '../types/sms.ts';

interface ExaminationsModuleProps {
  schoolId: number;
  schoolRole: string;
  lang: Language;
}

interface ExamItem {
  id: number;
  name: string;
  nameBn: string;
  examType: string;
  startDate: string;
  endDate: string;
  isApproved: boolean;
  isPublished: boolean;
  isLocked: boolean;
}

interface TabulationRow {
  studentId: number;
  studentCode: string;
  nameEn: string;
  nameBn: string;
  classId: number;
  className: string;
  classCategory: string;
  rollNumber: number;
  academicGroup: string;
  totalMarks: number;
  totalFullMarks: number;
  gpaWithoutFourth: number;
  fourthSubjectBonus: number;
  finalGpa: number;
  finalGrade: string;
  passedAllCompulsory: boolean;
  meritPosition: number | null;
  subjectMarks: {
    subjectId: number;
    subjectName: string;
    writtenMarks: number;
    mcqMarks: number;
    practicalMarks: number;
    totalMarks: number;
    fullMarks: number;
    gpa: number;
    letterGrade: string;
    isFourthSubject: boolean;
  }[];
  kindergartenAssessment: {
    languageSkill: string;
    numbersSkill: string;
    behaviourSkill: string;
    motorSkill: string;
    creativitySkill: string;
    teacherComment: string;
  } | null;
}

export const ExaminationsModule: React.FC<ExaminationsModuleProps> = ({
  schoolId,
  schoolRole,
  lang,
}) => {
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<SchoolSubject[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<number | null>(null);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');
  const [tabulation, setTabulation] = useState<TabulationRow[]>([]);
  const [viewMode, setViewMode] = useState<'tabulation' | 'marks' | 'kg_skills'>('tabulation');
  const [printableRow, setPrintableRow] = useState<TabulationRow | null>(null);

  const [markInputs, setMarkInputs] = useState<
    Record<number, { written: string; mcq: string; practical: string }>
  >({});
  const [kgForm, setKgForm] = useState({
    studentId: '',
    languageSkill: 'Excellent',
    numbersSkill: 'Good',
    behaviourSkill: 'Excellent',
    motorSkill: 'Good',
    creativitySkill: 'Good',
    teacherComment: '',
  });

  const [showNewExam, setShowNewExam] = useState(false);
  const [newExam, setNewExam] = useState({
    name: '',
    nameBn: '',
    examType: 'half_yearly',
    startDate: '2026-12-15',
    endDate: '2026-12-24',
  });

  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const t = TRANSLATIONS[lang];

  const isPrincipal = schoolRole === 'principal' || schoolRole === 'super_admin_support';
  const canManageExams = isPrincipal || schoolRole === 'office_admin';
  const canEnterMarks = canManageExams || schoolRole === 'teacher';

  const loadBase = useCallback(async () => {
    setLoading(true);
    try {
      const [exRes, acadRes, stuRes] = await Promise.all([
        schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/examinations`),
        schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/academic/overview`),
        schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/students?status=active`),
      ]);
      const exData = await exRes.json();
      const acadData = await acadRes.json();
      const stuData = await stuRes.json();

      const examList: ExamItem[] = exData.examinations ?? [];
      setExams(examList);
      setClasses(acadData.classes ?? []);
      setSubjects(acadData.subjects ?? []);
      setStudents(stuData.students ?? []);

      if (examList.length > 0 && !selectedExamId) {
        setSelectedExamId(examList[0].id);
      }
      if (acadData.classes?.length && !selectedClassId) {
        const hsClass = acadData.classes.find((c: SchoolClass) => c.category === 'high_school') ?? acadData.classes[0];
        setSelectedClassId(String(hsClass.id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load examinations.');
    } finally {
      setLoading(false);
    }
  }, [schoolId, schoolRole, selectedExamId, selectedClassId]);

  useEffect(() => {
    loadBase();
  }, [loadBase]);

  const loadTabulation = useCallback(async () => {
    if (!selectedExamId) return;
    try {
      const qs = selectedClassId ? `?classId=${selectedClassId}` : '';
      const res = await schoolFetch(
        schoolId,
        schoolRole,
        `/api/schools/${schoolId}/examinations/${selectedExamId}/tabulation${qs}`,
      );
      const data = await res.json();
      if (res.ok) {
        setTabulation(data.tabulation ?? []);
      }
    } catch {
      // Ignore if unpublished for guardian/student
    }
  }, [schoolId, schoolRole, selectedExamId, selectedClassId]);

  useEffect(() => {
    loadTabulation();
  }, [loadTabulation]);

  const classSubjects = subjects.filter((s) =>
    selectedClassId ? String(s.classId) === selectedClassId : true,
  );
  const classStudents = students.filter((s) =>
    selectedClassId ? String(s.enrollment?.classId) === selectedClassId : true,
  );
  const selectedExam = exams.find((e) => e.id === selectedExamId) ?? null;

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await schoolFetch(
        schoolId,
        schoolRole,
        `/api/schools/${schoolId}/examinations`,
        {
          method: 'POST',
          body: JSON.stringify(newExam),
        },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create exam.');
      setShowNewExam(false);
      setSelectedExamId(data.examination.id);
      setFeedback(`Created examination "${data.examination.name}".`);
      await loadBase();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create exam failed.');
    }
  };

  const handleSaveMarks = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExamId || !selectedSubjectId) return;
    setError('');
    setFeedback('');

    const sub = subjects.find((s) => String(s.id) === selectedSubjectId);
    const entries = classStudents.map((st) => {
      const inp = markInputs[st.id] ?? { written: '0', mcq: '0', practical: '0' };
      return {
        studentId: st.id,
        subjectId: Number(selectedSubjectId),
        writtenMarks: Number(inp.written || 0),
        mcqMarks: Number(inp.mcq || 0),
        practicalMarks: Number(inp.practical || 0),
        fullMarks: sub?.fullMarks ?? 100,
        passMarks: sub?.passMarks ?? 33,
        isFourthSubject: sub?.subjectType === 'fourth',
      };
    });

    try {
      const res = await schoolFetch(
        schoolId,
        schoolRole,
        `/api/schools/${schoolId}/examinations/${selectedExamId}/marks`,
        {
          method: 'POST',
          body: JSON.stringify({ entries }),
        },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save marks.');
      setFeedback(`Saved marks & computed NCTB grades for ${data.marks.length} student(s).`);
      await loadTabulation();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mark entry failed.');
    }
  };

  const handleSaveKgSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExamId || !kgForm.studentId) return;
    setError('');
    try {
      const res = await schoolFetch(
        schoolId,
        schoolRole,
        `/api/schools/${schoolId}/examinations/${selectedExamId}/kindergarten`,
        {
          method: 'POST',
          body: JSON.stringify({
            ...kgForm,
            studentId: Number(kgForm.studentId),
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save skill report.');
      setFeedback('Kindergarten skill evaluation saved.');
      await loadTabulation();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    }
  };

  const handleWorkflow = async (patch: { isApproved?: boolean; isPublished?: boolean; isLocked?: boolean }) => {
    if (!selectedExamId) return;
    try {
      const res = await schoolFetch(
        schoolId,
        schoolRole,
        `/api/schools/${schoolId}/examinations/${selectedExamId}/workflow`,
        {
          method: 'PATCH',
          body: JSON.stringify(patch),
        },
      );
      if (!res.ok) throw new Error('Workflow update failed.');
      await loadBase();
      await loadTabulation();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Workflow update failed.');
    }
  };

  if (loading && exams.length === 0) {
    return <div className="p-8 text-xs text-slate-500">{t.loading}</div>;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.exams}</h1>
          <p className="text-xs text-slate-500">
            {lang === 'bn'
              ? 'এনসিটিবি গ্রেডিং, চতুর্থ বিষয়ের জিপিএ বোনাস, মেধাতালিকা ও কিন্ডারগার্টেন দক্ষতা মূল্যায়ন'
              : 'NCTB GPA calculation with fourth-subject bonus, merit ranking, Kindergarten skill cards, and result publishing.'}
          </p>
        </div>

        {canManageExams && (
          <button
            type="button"
            onClick={() => setShowNewExam(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Create Examination
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800 no-print">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900 no-print">
          {feedback}
        </div>
      )}

      {/* Selection Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedExamId ?? ''}
            onChange={(e) => setSelectedExamId(Number(e.target.value))}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium"
          >
            {exams.length === 0 && <option value="">No examinations yet</option>}
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name} ({ex.startDate})
              </option>
            ))}
          </select>

          <select
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          >
            <option value="">All Classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('tabulation')}
              className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'tabulation' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Tabulation & Merit List
            </button>
            {canEnterMarks && (
              <>
                <button
                  type="button"
                  onClick={() => setViewMode('marks')}
                  className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                    viewMode === 'marks' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Mark Entry
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('kg_skills')}
                  className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                    viewMode === 'kg_skills' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  KG Skill Report
                </button>
              </>
            )}
          </div>

          {isPrincipal && selectedExam && (
            <div className="flex items-center gap-1.5">
              {!selectedExam.isApproved && (
                <button
                  type="button"
                  onClick={() => handleWorkflow({ isApproved: true })}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-700/30 px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {t.approve}
                </button>
              )}
              <button
                type="button"
                onClick={() => handleWorkflow({ isPublished: !selectedExam.isPublished })}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-900 cursor-pointer"
              >
                <Award className="w-3.5 h-3.5" />
                {selectedExam.isPublished ? 'Unpublish' : t.publish}
              </button>
              <button
                type="button"
                onClick={() => handleWorkflow({ isLocked: !selectedExam.isLocked })}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                {selectedExam.isLocked ? 'Unlock' : t.lock}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mode 1: Tabulation & Merit List */}
      {viewMode === 'tabulation' && !printableRow && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {tabulation.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No marks or evaluations entered for this selection yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Merit</th>
                    <th className="px-4 py-3 font-semibold">Student</th>
                    <th className="px-4 py-3 font-semibold">Class & Roll</th>
                    <th className="px-4 py-3 font-semibold text-right">Total Marks</th>
                    <th className="px-4 py-3 font-semibold text-right">4th Sub Bonus</th>
                    <th className="px-4 py-3 font-semibold text-right">Final GPA</th>
                    <th className="px-4 py-3 font-semibold">Grade / KG Skill</th>
                    <th className="px-4 py-3 font-semibold text-right">Mark Sheet</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tabulation.map((row) => (
                    <tr key={row.studentId} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono tabular-nums font-bold text-emerald-800">
                        {row.meritPosition ? `#${row.meritPosition}` : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{row.nameEn}</div>
                        <div className="text-slate-500 font-mono">{row.studentCode}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {row.className} · Roll #{row.rollNumber}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                        {row.totalMarks} / {row.totalFullMarks}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-sky-700">
                        +{row.fourthSubjectBonus.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                        {row.finalGpa.toFixed(2)}
                      </td>
                      <td className="px-4 py-3">
                        {row.subjectMarks.length > 0 ? (
                          <span
                            className={`font-bold ${
                              row.finalGrade === 'F' ? 'text-red-700' : 'text-emerald-800'
                            }`}
                          >
                            {row.finalGrade}
                          </span>
                        ) : row.kindergartenAssessment ? (
                          <span className="text-slate-700">
                            Lang: {row.kindergartenAssessment.languageSkill} · Num:{' '}
                            {row.kindergartenAssessment.numbersSkill}
                          </span>
                        ) : (
                          'Pending'
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setPrintableRow(row)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <Printer className="w-3 h-3" />
                          Mark Sheet
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Printable Individual Mark Sheet */}
      {printableRow && (
        <div className="bg-white border border-slate-300 rounded-xl p-8 space-y-6 print-sheet">
          <div className="flex items-start justify-between border-b border-slate-200 pb-4">
            <div className="flex items-center gap-4">
              <img
                src="/src/assets/images/school_crest_emblem_1797259666141.jpg"
                alt="School crest"
                referrerPolicy="no-referrer"
                className="w-14 h-14 object-contain rounded-lg border border-slate-200"
              />
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Academic Transcript / Progress Report
                </h2>
                <p className="text-xs text-slate-600">
                  {selectedExam?.name} · Bangladesh NCTB Standard
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                {t.print}
              </button>
              <button
                type="button"
                onClick={() => setPrintableRow(null)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-700 cursor-pointer"
              >
                Back
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 p-4 rounded-lg border border-slate-200">
            <div>
              <span className="text-slate-500 block">Student Name</span>
              <strong className="text-slate-900">{printableRow.nameEn}</strong>
            </div>
            <div>
              <span className="text-slate-500 block">Student ID</span>
              <strong className="font-mono text-slate-900">{printableRow.studentCode}</strong>
            </div>
            <div>
              <span className="text-slate-500 block">Class & Roll</span>
              <strong className="text-slate-900">
                {printableRow.className} · #{printableRow.rollNumber}
              </strong>
            </div>
            <div>
              <span className="text-slate-500 block">Final GPA & Grade</span>
              <strong className="font-mono text-emerald-800">
                {printableRow.finalGpa.toFixed(2)} ({printableRow.finalGrade})
              </strong>
            </div>
          </div>

          {printableRow.subjectMarks.length > 0 && (
            <table className="w-full text-left text-xs border border-slate-200">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Subject</th>
                  <th className="px-3 py-2 text-right">Written</th>
                  <th className="px-3 py-2 text-right">MCQ</th>
                  <th className="px-3 py-2 text-right">Practical</th>
                  <th className="px-3 py-2 text-right">Total</th>
                  <th className="px-3 py-2 text-right">GPA</th>
                  <th className="px-3 py-2 text-right">Grade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {printableRow.subjectMarks.map((m) => (
                  <tr key={m.subjectId}>
                    <td className="px-3 py-2 font-medium">
                      {m.subjectName} {m.isFourthSubject ? '(4th Subject)' : ''}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{m.writtenMarks}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{m.mcqMarks}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{m.practicalMarks}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">
                      {m.totalMarks} / {m.fullMarks}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{m.gpa.toFixed(2)}</td>
                    <td className="px-3 py-2 text-right font-bold">{m.letterGrade}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {printableRow.kindergartenAssessment && (
            <div className="border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
              <h3 className="font-semibold text-slate-900">Kindergarten Skill Assessment</h3>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>Language: <strong>{printableRow.kindergartenAssessment.languageSkill}</strong></div>
                <div>Numbers: <strong>{printableRow.kindergartenAssessment.numbersSkill}</strong></div>
                <div>Behaviour: <strong>{printableRow.kindergartenAssessment.behaviourSkill}</strong></div>
                <div>Motor Skills: <strong>{printableRow.kindergartenAssessment.motorSkill}</strong></div>
                <div>Creativity: <strong>{printableRow.kindergartenAssessment.creativitySkill}</strong></div>
              </div>
              <p className="text-slate-600 pt-1">
                Teacher Remarks: {printableRow.kindergartenAssessment.teacherComment}
              </p>
            </div>
          )}

          <div className="flex justify-between pt-8 text-xs text-slate-500">
            <div className="border-t border-slate-300 pt-1 px-4">Class Teacher Signature</div>
            <div className="border-t border-slate-300 pt-1 px-4">Principal / Head Teacher Seal</div>
          </div>
        </div>
      )}

      {/* Mode 2: Subject Mark Entry */}
      {viewMode === 'marks' && (
        <form
          onSubmit={handleSaveMarks}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              required
              value={selectedSubjectId}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium"
            >
              <option value="">Select Subject to Enter Marks</option>
              {classSubjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.code} · {sub.name} ({sub.subjectType})
                </option>
              ))}
            </select>

            <button
              type="submit"
              disabled={!selectedSubjectId || selectedExam?.isLocked}
              className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
            >
              {selectedExam?.isLocked ? 'Exam Locked' : 'Save & Calculate GPA'}
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Roll & Student</th>
                  <th className="px-3 py-2">Written</th>
                  <th className="px-3 py-2">MCQ</th>
                  <th className="px-3 py-2">Practical</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {classStudents.map((st) => {
                  const val = markInputs[st.id] ?? { written: '', mcq: '', practical: '' };
                  return (
                    <tr key={st.id}>
                      <td className="px-3 py-2 font-medium">
                        #{st.enrollment?.rollNumber} · {st.nameEn}
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={val.written}
                          onChange={(e) =>
                            setMarkInputs({
                              ...markInputs,
                              [st.id]: { ...val, written: e.target.value },
                            })
                          }
                          placeholder="0"
                          className="w-20 rounded border border-slate-300 px-2 py-1 font-mono"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={val.mcq}
                          onChange={(e) =>
                            setMarkInputs({
                              ...markInputs,
                              [st.id]: { ...val, mcq: e.target.value },
                            })
                          }
                          placeholder="0"
                          className="w-20 rounded border border-slate-300 px-2 py-1 font-mono"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={val.practical}
                          onChange={(e) =>
                            setMarkInputs({
                              ...markInputs,
                              [st.id]: { ...val, practical: e.target.value },
                            })
                          }
                          placeholder="0"
                          className="w-20 rounded border border-slate-300 px-2 py-1 font-mono"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </form>
      )}

      {/* Mode 3: Kindergarten Skill-Based Progress Report */}
      {viewMode === 'kg_skills' && (
        <form
          onSubmit={handleSaveKgSkill}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 max-w-2xl"
        >
          <h2 className="text-sm font-bold text-slate-900">Kindergarten Skill Progress Evaluation</h2>
          <label className="block text-xs font-medium text-slate-700">
            Select Student *
            <select
              required
              value={kgForm.studentId}
              onChange={(e) => setKgForm({ ...kgForm, studentId: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="">Choose student...</option>
              {classStudents.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.nameEn} ({st.enrollment?.className})
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(
              [
                ['languageSkill', 'Language & Literacy'],
                ['numbersSkill', 'Numbers & Counting'],
                ['behaviourSkill', 'Social Behaviour'],
                ['motorSkill', 'Motor Skills'],
                ['creativitySkill', 'Art & Creativity'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="block text-xs font-medium text-slate-700">
                {label}
                <select
                  value={kgForm[key]}
                  onChange={(e) => setKgForm({ ...kgForm, [key]: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="Excellent">Excellent</option>
                  <option value="Good">Good</option>
                  <option value="Developing">Developing</option>
                  <option value="Needs Support">Needs Support</option>
                </select>
              </label>
            ))}
          </div>
          <label className="block text-xs font-medium text-slate-700">
            Teacher Comments
            <textarea
              rows={2}
              value={kgForm.teacherComment}
              onChange={(e) => setKgForm({ ...kgForm, teacherComment: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </label>
          <button
            type="submit"
            className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            Save Skill Report
          </button>
        </form>
      )}

      {/* Modal: Create Exam */}
      {showNewExam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleCreateExam}
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl border border-slate-200 space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900">Create Examination</h2>
            <label className="block text-xs font-medium text-slate-700">
              Examination Name (English) *
              <input
                required
                value={newExam.name}
                onChange={(e) => setNewExam({ ...newExam, name: e.target.value })}
                placeholder="e.g., Half-Yearly Examination 2026"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              পরীক্ষার নাম (বাংলা)
              <input
                value={newExam.nameBn}
                onChange={(e) => setNewExam({ ...newExam, nameBn: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Exam Type
              <select
                value={newExam.examType}
                onChange={(e) => setNewExam({ ...newExam, examType: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="class_test">Class Test</option>
                <option value="assessment">Kindergarten Assessment</option>
                <option value="half_yearly">Half-Yearly Examination</option>
                <option value="annual">Annual Examination</option>
                <option value="test_exam">SSC Test Examination</option>
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-slate-700">
                Start Date
                <input
                  type="date"
                  value={newExam.startDate}
                  onChange={(e) => setNewExam({ ...newExam, startDate: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                End Date
                <input
                  type="date"
                  value={newExam.endDate}
                  onChange={(e) => setNewExam({ ...newExam, endDate: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewExam(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Create Exam
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
