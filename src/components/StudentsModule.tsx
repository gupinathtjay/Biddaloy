import React, { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight, Download, Eye, History, Pencil, Plus, Search, UserCheck } from 'lucide-react';
import { schoolFetch } from '../lib/firebase.ts';
import { formatBdt, formatDhakaDate, type Language, TRANSLATIONS } from '../lib/i18n.ts';
import { canRoleEditStudents } from '../lib/studentUpdate.ts';
import type {
  AcademicSession,
  SchoolClass,
  SchoolSection,
  SchoolShift,
  StudentGuardianInfo,
  StudentRecord,
  StudentUpdateHistoryEntry,
} from '../types/sms.ts';
import { EditStudentModal } from './EditStudentModal.tsx';

interface StudentsModuleProps {
  schoolId: number;
  schoolRole: string;
  lang: Language;
}

interface StudentProfileDetail {
  student: StudentRecord;
  enrollments: {
    id: number;
    sessionName?: string;
    className: string;
    sectionName?: string;
    shiftName?: string;
    rollNumber: number;
    academicGroup: string;
    status: string;
  }[];
  guardians: StudentGuardianInfo[];
  attendanceHistory: { id: number; date: string; period: string; status: string }[];
  marks: { id: number; subjectId: number; totalMarks: string; letterGrade: string; gpa: string }[];
  invoices: { id: number; invoiceNumber: string; monthLabel: string; totalAmount: number; paidAmount: number; status: string }[];
  homework: { id: number; title: string; deadline: string }[];
  updateHistory?: StudentUpdateHistoryEntry[];
}

export const StudentsModule: React.FC<StudentsModuleProps> = ({
  schoolId,
  schoolRole,
  lang,
}) => {
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [sections, setSections] = useState<SchoolSection[]>([]);
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [shifts, setShifts] = useState<SchoolShift[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [showAdmitModal, setShowAdmitModal] = useState(false);
  const [showPromoteModal, setShowPromoteModal] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [profileDetail, setProfileDetail] = useState<StudentProfileDetail | null>(null);
  const [editingStudentId, setEditingStudentId] = useState<number | null>(null);

  const [admitForm, setAdmitForm] = useState({
    nameEn: '',
    nameBn: '',
    dob: '2015-01-15',
    gender: 'male',
    bloodGroup: 'O+',
    presentAddress: '',
    permanentAddress: '',
    previousSchool: '',
    fatherName: '',
    motherName: '',
    emergencyContact: '',
    medicalNotes: '',
    guardianName: '',
    guardianPhone: '',
    guardianEmail: '',
    guardianRelationship: 'Father',
    guardianConsent: true,
    classId: '',
    sectionId: '',
    academicGroup: 'general',
    rollNumber: '1',
    initialStatus: 'active',
  });

  const [promoteForm, setPromoteForm] = useState({
    targetSessionId: '',
    targetClassId: '',
    targetSectionId: '',
  });

  const t = TRANSLATIONS[lang];
  const canEdit = canRoleEditStudents(schoolRole);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (search) qs.set('search', search);
      if (classFilter) qs.set('classId', classFilter);
      if (statusFilter) qs.set('status', statusFilter);

      const [stuRes, acadRes] = await Promise.all([
        schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/students?${qs.toString()}`),
        schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/academic/overview`),
      ]);
      const stuData = await stuRes.json();
      const acadData = await acadRes.json();
      if (!stuRes.ok) throw new Error(stuData.error || 'Failed to load students.');
      setStudents(stuData.students ?? []);
      setClasses(acadData.classes ?? []);
      setSections(acadData.sections ?? []);
      setSessions(acadData.sessions ?? []);
      setShifts(acadData.shifts ?? []);
      if (!admitForm.classId && acadData.classes?.length) {
        setAdmitForm((prev) => ({ ...prev, classId: String(acadData.classes[0].id) }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load student records.');
    } finally {
      setLoading(false);
    }
  }, [schoolId, schoolRole, search, classFilter, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAdmitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      const res = await schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/students`, {
        method: 'POST',
        body: JSON.stringify({
          ...admitForm,
          classId: Number(admitForm.classId),
          sectionId: admitForm.sectionId ? Number(admitForm.sectionId) : null,
          rollNumber: Number(admitForm.rollNumber || 1),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Admission failed.');
      setShowAdmitModal(false);
      setSuccess(`Admitted ${data.student.nameEn} (${data.student.studentCode}).`);
      setAdmitForm((prev) => ({
        ...prev,
        nameEn: '',
        nameBn: '',
        fatherName: '',
        motherName: '',
        guardianName: '',
        guardianPhone: '',
        guardianEmail: '',
        emergencyContact: '',
        presentAddress: '',
        permanentAddress: '',
      }));
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admission failed.');
    }
  };

  const handleUpdateStatus = async (studentId: number, status: string) => {
    try {
      const res = await schoolFetch(
        schoolId,
        schoolRole,
        `/api/schools/${schoolId}/students/${studentId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        },
      );
      if (!res.ok) throw new Error('Status update failed.');
      setSuccess(`Student record updated to ${status}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleViewProfile = async (studentId: number) => {
    try {
      const res = await schoolFetch(
        schoolId,
        schoolRole,
        `/api/schools/${schoolId}/students/${studentId}`,
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load profile.');
      setProfileDetail(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load profile.');
    }
  };

  const handlePromoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await schoolFetch(
        schoolId,
        schoolRole,
        `/api/schools/${schoolId}/students/promote`,
        {
          method: 'POST',
          body: JSON.stringify({
            studentIds: selectedIds,
            targetSessionId: Number(promoteForm.targetSessionId),
            targetClassId: Number(promoteForm.targetClassId),
            targetSectionId: promoteForm.targetSectionId ? Number(promoteForm.targetSectionId) : null,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Promotion failed.');
      setShowPromoteModal(false);
      setSelectedIds([]);
      setSuccess(`Promoted ${data.promotedCount} student(s) to next academic session.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Promotion failed.');
    }
  };

  const handleEditSaved = async (updatedStudentId: number, summaryMessage: string) => {
    setEditingStudentId(null);
    setSuccess(summaryMessage);
    await loadData();
    if (profileDetail?.student.id === updatedStudentId) {
      await handleViewProfile(updatedStudentId);
    }
  };

  const handleExportCsv = () => {
    const header =
      'Student ID,English Name,Bangla Name,Class,Section,Roll,Gender,Blood Group,Guardian,Emergency Contact,Status\n';
    const rows = students
      .map(
        (s) =>
          `"${s.studentCode}","${s.nameEn}","${s.nameBn}","${s.enrollment?.className || ''}","${
            s.enrollment?.sectionName || ''
          }","${s.enrollment?.rollNumber || ''}","${s.gender}","${s.bloodGroup}","${
            s.primaryGuardian?.nameEn || s.fatherName || ''
          }","${s.emergencyContact}","${s.status}"`,
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `students-school-${schoolId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectedClassObj = classes.find((c) => String(c.id) === admitForm.classId);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.admissions}</h1>
          <p className="text-xs text-slate-500">
            {lang === 'bn'
              ? 'ভর্তি আবেদন, শিক্ষার্থী প্রোফাইল, অভিভাবক সংযুক্তি ও শ্রেণি উত্তীর্ণকরণ'
              : 'Online admission registration, guardian consent, profiles, CSV export, and session promotion.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          {canEdit && selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => setShowPromoteModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700/30 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900 cursor-pointer whitespace-nowrap"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              Promote Selected ({selectedIds.length})
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={() => setShowAdmitModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {lang === 'bn' ? 'নতুন শিক্ষার্থী ভর্তি' : 'Admit Student'}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
          {success}
        </div>
      )}

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-3 bg-white border border-slate-200 rounded-xl p-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-none focus:border-emerald-700"
          />
        </div>
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-700"
        >
          <option value="">All Classes</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {lang === 'bn' && c.nameBn ? c.nameBn : c.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-700"
        >
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="pending">Pending Approval</option>
          <option value="archived">Archived</option>
          <option value="transferred">Transferred</option>
        </select>
      </div>

      {/* Students Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-xs text-slate-500">{t.loading}</div>
        ) : students.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-900">{t.noRecords}</p>
            <p className="text-xs text-slate-500">
              Use "Admit Student" to register students with guardian consent.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  {canEdit && <th className="px-3 py-3 w-8" />}
                  <th className="px-4 py-3 font-semibold">Student ID</th>
                  <th className="px-4 py-3 font-semibold">Student Name (EN / বাংলা)</th>
                  <th className="px-4 py-3 font-semibold">Class & Roll</th>
                  <th className="px-4 py-3 font-semibold">Guardian & Contact</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50">
                    {canEdit && (
                      <td className="px-3 py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(st.id)}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked ? [...prev, st.id] : prev.filter((id) => id !== st.id),
                            )
                          }
                        />
                      </td>
                    )}
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                      {st.studentCode}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        {st.photoUrl ? (
                          <img
                            src={st.photoUrl}
                            alt={st.nameEn}
                            className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200/70 text-emerald-900 flex items-center justify-center text-[11px] font-bold shrink-0">
                            {st.nameEn.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="font-semibold text-slate-900">{st.nameEn}</div>
                          <div className="text-slate-500">{st.nameBn || '—'}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      <div>
                        {st.enrollment?.className || 'Unassigned'}
                        {st.enrollment?.sectionName ? ` (${st.enrollment.sectionName})` : ''}
                      </div>
                      <div className="text-slate-500 font-mono tabular-nums">
                        Roll #{st.enrollment?.rollNumber ?? '—'}
                        {st.enrollment?.academicGroup && st.enrollment.academicGroup !== 'general'
                          ? ` · ${st.enrollment.academicGroup}`
                          : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      <div>{st.primaryGuardian?.nameEn || st.fatherName || '—'}</div>
                      <div className="text-slate-500 font-mono">
                        {st.emergencyContact || st.primaryGuardian?.phone || '—'}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-medium capitalize ${
                          st.status === 'active'
                            ? 'text-emerald-700'
                            : st.status === 'pending'
                              ? 'text-amber-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {st.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleViewProfile(st.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          Profile
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => setEditingStudentId(st.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-700/30 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            Edit
                          </button>
                        )}
                        {canEdit && st.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(st.id, 'active')}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-800 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-900 cursor-pointer"
                          >
                            <UserCheck className="w-3 h-3" />
                            Approve
                          </button>
                        )}
                        {canEdit && st.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(st.id, 'archived')}
                            className="rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            Archive
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Admission Form */}
      {showAdmitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <form
            onSubmit={handleAdmitSubmit}
            className="w-full max-w-2xl rounded-xl bg-white p-6 shadow-xl border border-slate-200 space-y-4 my-8 max-h-[90vh] overflow-y-auto"
          >
            <h2 className="text-base font-bold text-slate-900">Student Admission & Enrollment Form</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-slate-700">
                Student Name (English) *
                <input
                  required
                  value={admitForm.nameEn}
                  onChange={(e) => setAdmitForm({ ...admitForm, nameEn: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                শিক্ষার্থীর নাম (বাংলা)
                <input
                  value={admitForm.nameBn}
                  onChange={(e) => setAdmitForm({ ...admitForm, nameBn: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Date of Birth *
                <input
                  type="date"
                  required
                  value={admitForm.dob}
                  onChange={(e) => setAdmitForm({ ...admitForm, dob: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Gender *
                <select
                  value={admitForm.gender}
                  onChange={(e) => setAdmitForm({ ...admitForm, gender: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                >
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Class *
                <select
                  required
                  value={admitForm.classId}
                  onChange={(e) => setAdmitForm({ ...admitForm, classId: e.target.value, sectionId: '' })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.nameBn})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Section
                <select
                  value={admitForm.sectionId}
                  onChange={(e) => setAdmitForm({ ...admitForm, sectionId: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                >
                  <option value="">Default Section</option>
                  {sections
                    .filter((s) => String(s.classId) === admitForm.classId)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        Section {s.name}
                      </option>
                    ))}
                </select>
              </label>
              {selectedClassObj?.hasGroups && (
                <label className="block text-xs font-medium text-slate-700">
                  Academic Group (Classes 9–10)
                  <select
                    value={admitForm.academicGroup}
                    onChange={(e) => setAdmitForm({ ...admitForm, academicGroup: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  >
                    <option value="science">Science</option>
                    <option value="business_studies">Business Studies</option>
                    <option value="humanities">Humanities</option>
                  </select>
                </label>
              )}
              <label className="block text-xs font-medium text-slate-700">
                Roll Number
                <input
                  type="number"
                  min={1}
                  value={admitForm.rollNumber}
                  onChange={(e) => setAdmitForm({ ...admitForm, rollNumber: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Blood Group (Optional)
                <select
                  value={admitForm.bloodGroup}
                  onChange={(e) => setAdmitForm({ ...admitForm, bloodGroup: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                >
                  <option value="">Unknown</option>
                  {['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'].map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Father's Name
                <input
                  value={admitForm.fatherName}
                  onChange={(e) => setAdmitForm({ ...admitForm, fatherName: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Mother's Name
                <input
                  value={admitForm.motherName}
                  onChange={(e) => setAdmitForm({ ...admitForm, motherName: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Guardian Phone / Emergency Contact *
                <input
                  required
                  value={admitForm.emergencyContact}
                  onChange={(e) => setAdmitForm({ ...admitForm, emergencyContact: e.target.value })}
                  placeholder="017XXXXXXXX"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Guardian Google Email (for Parent Portal)
                <input
                  type="email"
                  value={admitForm.guardianEmail}
                  onChange={(e) => setAdmitForm({ ...admitForm, guardianEmail: e.target.value })}
                  placeholder="parent@gmail.com"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Previous School (if transfer)
                <input
                  value={admitForm.previousSchool}
                  onChange={(e) => setAdmitForm({ ...admitForm, previousSchool: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Admission Workflow Status
                <select
                  value={admitForm.initialStatus}
                  onChange={(e) => setAdmitForm({ ...admitForm, initialStatus: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                >
                  <option value="active">Approve & Enroll Immediately</option>
                  <option value="pending">Save as Pending Principal Approval</option>
                </select>
              </label>
            </div>

            <label className="block text-xs font-medium text-slate-700">
              Present Address
              <input
                value={admitForm.presentAddress}
                onChange={(e) => setAdmitForm({ ...admitForm, presentAddress: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </label>

            <label className="flex items-start gap-2 text-xs text-slate-700 pt-1">
              <input
                type="checkbox"
                required
                checked={admitForm.guardianConsent}
                onChange={(e) => setAdmitForm({ ...admitForm, guardianConsent: e.target.checked })}
                className="mt-0.5"
              />
              <span>
                Guardian consent obtained and verified for storing student identity, academic, and
                emergency contact records under Bangladesh child data protection guidelines.
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAdmitModal(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 cursor-pointer"
              >
                Complete Admission
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Student Promotion */}
      {showPromoteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handlePromoteSubmit}
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl border border-slate-200 space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900">
              Promote {selectedIds.length} Selected Student(s)
            </h2>
            <label className="block text-xs font-medium text-slate-700">
              Target Academic Session *
              <select
                required
                value={promoteForm.targetSessionId}
                onChange={(e) => setPromoteForm({ ...promoteForm, targetSessionId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Select session</option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Target Class *
              <select
                required
                value={promoteForm.targetClassId}
                onChange={(e) => setPromoteForm({ ...promoteForm, targetClassId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Select class</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowPromoteModal(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Promote Students
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Full Student Profile */}
      {profileDetail && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="w-full max-w-3xl rounded-xl bg-white p-6 shadow-xl border border-slate-200 space-y-5 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="flex items-start gap-3.5">
                {profileDetail.student.photoUrl ? (
                  <img
                    src={profileDetail.student.photoUrl}
                    alt={profileDetail.student.nameEn}
                    className="w-16 h-16 rounded-xl object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center justify-center text-base font-bold shrink-0">
                    {profileDetail.student.nameEn.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <p className="text-xs font-mono tabular-nums text-emerald-800">
                    {profileDetail.student.studentCode}
                  </p>
                  <h2 className="text-lg font-bold text-slate-900">
                    {profileDetail.student.nameEn}{' '}
                    {profileDetail.student.nameBn ? `· ${profileDetail.student.nameBn}` : ''}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    DOB: <span className="font-mono">{profileDetail.student.dob}</span> · Gender:{' '}
                    <span className="capitalize">{profileDetail.student.gender}</span> · Blood Group:{' '}
                    {profileDetail.student.bloodGroup || 'N/A'} · Status:{' '}
                    <span className="capitalize font-medium">{profileDetail.student.status}</span>
                  </p>
                  {profileDetail.student.updatedAt && (
                    <p className="text-[11px] text-slate-400 mt-1">
                      Last updated: {formatDhakaDate(profileDetail.student.updatedAt, lang)}
                      {profileDetail.student.updatedByName
                        ? ` by ${profileDetail.student.updatedByName}`
                        : ''}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setEditingStudentId(profileDetail.student.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit Student
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setProfileDetail(null)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="border border-slate-200 rounded-lg p-4 space-y-1.5">
                <h3 className="font-semibold text-slate-900">Parent & Guardian Information</h3>
                <p>
                  Father: <span className="font-medium">{profileDetail.student.fatherName || '—'}</span>
                  {profileDetail.student.fatherPhone ? ` (${profileDetail.student.fatherPhone})` : ''}
                  {profileDetail.student.fatherOccupation
                    ? ` · ${profileDetail.student.fatherOccupation}`
                    : ''}
                </p>
                <p>
                  Mother: <span className="font-medium">{profileDetail.student.motherName || '—'}</span>
                  {profileDetail.student.motherPhone ? ` (${profileDetail.student.motherPhone})` : ''}
                  {profileDetail.student.motherOccupation
                    ? ` · ${profileDetail.student.motherOccupation}`
                    : ''}
                </p>
                <p>Emergency Contact: {profileDetail.student.emergencyContact || '—'}</p>
                <p>Present Address: {profileDetail.student.presentAddress || '—'}</p>
                <p>Permanent Address: {profileDetail.student.permanentAddress || '—'}</p>
                {profileDetail.guardians.map((g) => (
                  <p key={g.id} className="text-slate-700 pt-1 border-t border-slate-100">
                    Guardian ({g.relationship}): <span className="font-medium">{g.nameEn}</span> ·{' '}
                    <span className="font-mono">{g.phone || '—'}</span>
                    {g.email ? ` · ${g.email}` : ''}
                  </p>
                ))}
              </div>

              <div className="border border-slate-200 rounded-lg p-4 space-y-1.5">
                <h3 className="font-semibold text-slate-900">Academic & Medical Summary</h3>
                {profileDetail.enrollments.map((enr) => (
                  <div key={enr.id} className="flex justify-between py-1 border-b border-slate-100">
                    <span>
                      {enr.sessionName ? `${enr.sessionName} · ` : ''}
                      {enr.className}
                      {enr.sectionName ? ` (${enr.sectionName})` : ''}
                      {enr.shiftName ? ` · ${enr.shiftName}` : ''} · Roll #{enr.rollNumber}
                    </span>
                    <span className="capitalize text-slate-500">{enr.status}</span>
                  </div>
                ))}
                <p className="pt-1">
                  Admission Date:{' '}
                  <span className="font-mono">{profileDetail.student.admissionDate || '—'}</span>
                </p>
                <p>Previous School: {profileDetail.student.previousSchool || '—'}</p>
                <p>Medical Notes: {profileDetail.student.medicalNotes || 'None reported'}</p>
                <p>Special Instructions: {profileDetail.student.specialInstructions || 'None'}</p>
                <p>
                  Guardian Consent:{' '}
                  <span className="font-medium">
                    {profileDetail.student.guardianConsent ? 'Verified' : 'Pending'}
                  </span>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="border border-slate-200 rounded-lg p-4 space-y-2">
                <h3 className="font-semibold text-slate-900">
                  Recent Attendance ({profileDetail.attendanceHistory.length} days)
                </h3>
                {profileDetail.attendanceHistory.length === 0 ? (
                  <p className="text-slate-500">No attendance recorded yet.</p>
                ) : (
                  profileDetail.attendanceHistory.slice(0, 6).map((a) => (
                    <div key={a.id} className="flex justify-between">
                      <span className="font-mono">{formatDhakaDate(a.date, lang)}</span>
                      <span className="capitalize font-medium">{a.status}</span>
                    </div>
                  ))
                )}
              </div>

              <div className="border border-slate-200 rounded-lg p-4 space-y-2">
                <h3 className="font-semibold text-slate-900">Fee Invoices</h3>
                {profileDetail.invoices.length === 0 ? (
                  <p className="text-slate-500">No invoices issued.</p>
                ) : (
                  profileDetail.invoices.slice(0, 5).map((inv) => (
                    <div key={inv.id} className="flex justify-between">
                      <span>{inv.monthLabel}</span>
                      <span className="font-mono tabular-nums">
                        {formatBdt(inv.paidAmount, lang)} / {formatBdt(inv.totalAmount, lang)} ({inv.status})
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Authorized-Only Information Update History */}
            {canEdit && (
              <div className="border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
                    <History className="w-4 h-4 text-emerald-800" />
                    Information Update History
                  </h3>
                  <span className="text-[11px] text-slate-500">
                    Authorized administrator audit log
                  </span>
                </div>

                {!profileDetail.updateHistory || profileDetail.updateHistory.length === 0 ? (
                  <p className="text-slate-500">No profile modifications recorded yet.</p>
                ) : (
                  <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                    {profileDetail.updateHistory.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-lg border border-slate-100 bg-slate-50 p-3 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                          <span className="font-semibold text-slate-900">
                            {entry.modifiedByName || entry.modifiedByEmail} ({entry.modifiedByRole})
                          </span>
                          <span className="font-mono tabular-nums">
                            {new Date(entry.createdAt).toLocaleString('en-GB', {
                              timeZone: 'Asia/Dhaka',
                              dateStyle: 'medium',
                              timeStyle: 'short',
                            })}
                          </span>
                        </div>
                        <div className="divide-y divide-slate-200/70">
                          {entry.changesJson.map((chg, idx) => (
                            <div key={`${entry.id}-${idx}`} className="py-1 flex flex-wrap justify-between gap-2">
                              <span className="font-medium text-slate-700">{chg.label}</span>
                              <span className="text-slate-600">
                                <span className="line-through text-slate-400 mr-1.5">
                                  {chg.oldValue}
                                </span>
                                <span className="text-emerald-800 font-medium">→ {chg.newValue}</span>
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Edit Student Information */}
      {canEdit && editingStudentId !== null && (
        <EditStudentModal
          schoolId={schoolId}
          schoolRole={schoolRole}
          studentId={editingStudentId}
          lang={lang}
          classes={classes}
          sections={sections}
          sessions={sessions}
          shifts={shifts}
          onClose={() => setEditingStudentId(null)}
          onSaved={handleEditSaved}
        />
      )}
    </div>
  );
};
