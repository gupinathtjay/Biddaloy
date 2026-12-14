import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, BookOpen, Calendar, Plus, Printer, Trash2 } from 'lucide-react';
import { schoolFetch } from '../lib/firebase.ts';
import { type Language, TRANSLATIONS } from '../lib/i18n.ts';
import type { SchoolClass, SchoolSection, SchoolSubject, StaffRecord } from '../types/sms.ts';

interface RoutineHomeworkModuleProps {
  schoolId: number;
  schoolRole: string;
  lang: Language;
  mode: 'routine' | 'homework';
}

interface RoutineRow {
  id: number;
  classId: number;
  sectionId: number | null;
  dayOfWeek: string;
  periodNumber: number;
  startTime: string;
  endTime: string;
  className: string;
  sectionName: string;
  subjectName: string;
  teacherName: string;
  roomNumber: string;
  isBreak: boolean;
}

interface HomeworkRow {
  id: number;
  className: string;
  subjectName: string;
  title: string;
  description: string;
  deadline: string;
  attachmentName: string;
}

export const RoutineHomeworkModule: React.FC<RoutineHomeworkModuleProps> = ({
  schoolId,
  schoolRole,
  lang,
  mode,
}) => {
  const [routines, setRoutines] = useState<RoutineRow[]>([]);
  const [homeworkList, setHomeworkList] = useState<HomeworkRow[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [sections, setSections] = useState<SchoolSection[]>([]);
  const [subjects, setSubjects] = useState<SchoolSubject[]>([]);
  const [teachers, setTeachers] = useState<StaffRecord[]>([]);

  const [classFilter, setClassFilter] = useState('');
  const [rForm, setRForm] = useState({
    classId: '',
    sectionId: '',
    dayOfWeek: 'Sunday',
    periodNumber: '1',
    startTime: '08:30',
    endTime: '09:15',
    subjectId: '',
    teacherStaffId: '',
    roomNumber: '201',
    isBreak: false,
  });

  const [hwForm, setHwForm] = useState({
    classId: '',
    subjectId: '',
    title: '',
    description: '',
    deadline: '2026-12-22',
    attachmentName: '',
  });

  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const t = TRANSLATIONS[lang];

  const canManageRoutine =
    schoolRole === 'principal' || schoolRole === 'office_admin' || schoolRole === 'super_admin_support';
  const canCreateHomework = canManageRoutine || schoolRole === 'teacher';

  const loadData = useCallback(async () => {
    try {
      const [acadRes, rRes, hwRes] = await Promise.all([
        schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/academic/overview`),
        schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/routines`),
        schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/homework`),
      ]);
      const acadData = await acadRes.json();
      const rData = await rRes.json();
      const hwData = await hwRes.json();

      setClasses(acadData.classes ?? []);
      setSections(acadData.sections ?? []);
      setSubjects(acadData.subjects ?? []);
      setTeachers(acadData.teachers ?? []);
      setRoutines(rData.routines ?? []);
      setHomeworkList(hwData.homework ?? []);

      if (acadData.classes?.length) {
        const firstId = String(acadData.classes[0].id);
        setRForm((p) => (p.classId ? p : { ...p, classId: firstId }));
        setHwForm((p) => (p.classId ? p : { ...p, classId: firstId }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load data.');
    }
  }, [schoolId, schoolRole]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAddRoutine = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      const res = await schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/routines`, {
        method: 'POST',
        body: JSON.stringify({
          ...rForm,
          classId: Number(rForm.classId),
          sectionId: rForm.sectionId ? Number(rForm.sectionId) : null,
          periodNumber: Number(rForm.periodNumber),
          subjectId: rForm.subjectId ? Number(rForm.subjectId) : null,
          teacherStaffId: rForm.teacherStaffId ? Number(rForm.teacherStaffId) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Conflict detected.');
      setFeedback('Routine period scheduled with zero conflicts.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conflict detected.');
    }
  };

  const handleDeleteRoutine = async (id: number) => {
    await schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/routines/${id}`, {
      method: 'DELETE',
    });
    await loadData();
  };

  const handleAddHomework = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      const res = await schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/homework`, {
        method: 'POST',
        body: JSON.stringify({
          ...hwForm,
          classId: Number(hwForm.classId),
          subjectId: hwForm.subjectId ? Number(hwForm.subjectId) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to publish homework.');
      setHwForm((p) => ({ ...p, title: '', description: '', attachmentName: '' }));
      setFeedback('Homework published to students and guardians.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Homework error.');
    }
  };

  const visibleRoutines = routines.filter((r) =>
    classFilter ? String(r.classId) === classFilter : true,
  );

  if (mode === 'routine') {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 no-print">
          <div>
            <h1 className="text-xl font-bold text-slate-900">{t.routine}</h1>
            <p className="text-xs text-slate-500">
              Automatic conflict detection prevents double-booked teachers, classes, or rooms.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
            >
              <option value="">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              {t.print}
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 flex items-center gap-2 no-print">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {feedback && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900 no-print">
            {feedback}
          </div>
        )}

        {canManageRoutine && (
          <form
            onSubmit={handleAddRoutine}
            className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 items-end no-print"
          >
            <label className="text-xs font-medium text-slate-700">
              Class
              <select
                value={rForm.classId}
                onChange={(e) => setRForm({ ...rForm, classId: e.target.value, sectionId: '' })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-700">
              Day (BD Week)
              <select
                value={rForm.dayOfWeek}
                onChange={(e) => setRForm({ ...rForm, dayOfWeek: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'].map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-700">
              Period #
              <input
                type="number"
                min={1}
                max={8}
                value={rForm.periodNumber}
                onChange={(e) => setRForm({ ...rForm, periodNumber: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
              />
            </label>
            <label className="text-xs font-medium text-slate-700">
              Subject
              <select
                disabled={rForm.isBreak}
                value={rForm.subjectId}
                onChange={(e) => setRForm({ ...rForm, subjectId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option value="">Select subject...</option>
                {subjects
                  .filter((s) => String(s.classId) === rForm.classId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-700">
              Teacher
              <select
                disabled={rForm.isBreak}
                value={rForm.teacherStaffId}
                onChange={(e) => setRForm({ ...rForm, teacherStaffId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option value="">Select teacher...</option>
                {teachers.map((tc) => (
                  <option key={tc.id} value={tc.id}>
                    {tc.nameEn}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-700">
              Room
              <input
                value={rForm.roomNumber}
                onChange={(e) => setRForm({ ...rForm, roomNumber: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
              />
            </label>
            <div className="col-span-2 sm:col-span-4 lg:col-span-6 flex items-center justify-between pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={rForm.isBreak}
                  onChange={(e) => setRForm({ ...rForm, isBreak: e.target.checked })}
                />
                Break / Tiffin Period
              </label>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Schedule Slot
              </button>
            </div>
          </form>
        )}

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden print-sheet">
          {visibleRoutines.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              <Calendar className="w-6 h-6 text-slate-400 mx-auto mb-2" />
              {t.noRecords}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Day</th>
                    <th className="px-4 py-3 font-semibold">Period & Time</th>
                    <th className="px-4 py-3 font-semibold">Class</th>
                    <th className="px-4 py-3 font-semibold">Subject / Activity</th>
                    <th className="px-4 py-3 font-semibold">Teacher</th>
                    <th className="px-4 py-3 font-semibold">Room</th>
                    {canManageRoutine && <th className="px-4 py-3 text-right no-print">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleRoutines.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{r.dayOfWeek}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-600">
                        P{r.periodNumber} ({r.startTime}–{r.endTime})
                      </td>
                      <td className="px-4 py-2.5">
                        {r.className} {r.sectionName ? `(${r.sectionName})` : ''}
                      </td>
                      <td className="px-4 py-2.5 font-medium">
                        {r.isBreak ? 'Tiffin / Break Period' : r.subjectName || 'General'}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {r.isBreak ? '—' : r.teacherName || 'TBA'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-600">{r.roomNumber}</td>
                      {canManageRoutine && (
                        <td className="px-4 py-2.5 text-right no-print">
                          <button
                            type="button"
                            onClick={() => handleDeleteRoutine(r.id)}
                            className="text-slate-400 hover:text-red-600 cursor-pointer"
                            aria-label="Delete slot"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">{t.homework}</h1>
        <p className="text-xs text-slate-500">
          Simple mobile-friendly homework assignments and submission deadlines.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
          {feedback}
        </div>
      )}

      {canCreateHomework && (
        <form
          onSubmit={handleAddHomework}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
        >
          <h2 className="text-sm font-semibold text-slate-900">Assign Homework</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-xs font-medium text-slate-700">
              Class *
              <select
                required
                value={hwForm.classId}
                onChange={(e) => setHwForm({ ...hwForm, classId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-700">
              Subject
              <select
                value={hwForm.subjectId}
                onChange={(e) => setHwForm({ ...hwForm, subjectId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              >
                <option value="">General</option>
                {subjects
                  .filter((s) => String(s.classId) === hwForm.classId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-700">
              Deadline *
              <input
                type="date"
                required
                value={hwForm.deadline}
                onChange={(e) => setHwForm({ ...hwForm, deadline: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
            </label>
          </div>
          <input
            required
            value={hwForm.title}
            onChange={(e) => setHwForm({ ...hwForm, title: e.target.value })}
            placeholder="Assignment title..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <textarea
            required
            rows={2}
            value={hwForm.description}
            onChange={(e) => setHwForm({ ...hwForm, description: e.target.value })}
            placeholder="Instructions and textbook page numbers..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <button
            type="submit"
            className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            Publish Assignment
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {homeworkList.length === 0 ? (
          <div className="col-span-2 bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
            <BookOpen className="w-6 h-6 text-slate-400 mx-auto mb-2" />
            {t.noRecords}
          </div>
        ) : (
          homeworkList.map((hw) => (
            <div key={hw.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
              <div className="text-xs text-slate-500">
                {hw.className} · {hw.subjectName || 'General'} · Due{' '}
                <span className="font-mono text-amber-700 font-medium">{hw.deadline}</span>
              </div>
              <h3 className="text-sm font-bold text-slate-900">{hw.title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">{hw.description}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
