import React, { useCallback, useEffect, useState } from 'react';
import { Check, Plus, Shield, Trash2, UserPlus } from 'lucide-react';
import { schoolFetch } from '../lib/firebase.ts';
import { formatBdt, formatDhakaDate, getDhakaTodayIso, type Language, TRANSLATIONS } from '../lib/i18n.ts';
import type { SchoolClass, StaffRecord, StudentRecord } from '../types/sms.ts';

interface StaffKindergartenSettingsProps {
  schoolId: number;
  schoolRole: string;
  lang: Language;
  mode: 'staff' | 'kindergarten' | 'academics';
}

export const StaffKindergartenSettingsModule: React.FC<StaffKindergartenSettingsProps> = ({
  schoolId,
  schoolRole,
  lang,
  mode,
}) => {
  const [staff, setStaff] = useState<StaffRecord[]>([]);
  const [payroll, setPayroll] = useState<
    { id: number; staffId: number; monthLabel: string; netSalary: number; paymentStatus: string; paidAt: string }[]
  >([]);
  const [userRoles, setUserRoles] = useState<
    { id: number; email: string; role: string; isActive: boolean }[]
  >([]);

  // Kindergarten state
  const [pickups, setPickups] = useState<
    { id: number; studentId: number; studentName: string; name: string; relationship: string; phone: string; nidLast4: string }[]
  >([]);
  const [pickupLogs, setPickupLogs] = useState<
    { id: number; studentName: string; pickupPersonName: string; actionType: string; verifiedByStaffName: string; loggedAt: string }[]
  >([]);
  const [diaries, setDiaries] = useState<
    { id: number; studentName: string; diaryDate: string; activities: string; mealNotes: string; napNotes: string; teacherComments: string }[]
  >([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);

  // Academics & Settings state
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<{ id: number; classId: number; name: string; code: string; subjectType: string; groupName: string }[]>([]);
  const [settings, setSettings] = useState<{
    smsProvider: string;
    smsEnabled: boolean;
    smsCostPerSegmentBdt: string;
    paymentGateway: string;
    enableKindergartenNumericMarks: boolean;
  } | null>(null);

  const [staffForm, setStaffForm] = useState({
    nameEn: '',
    roleType: 'teacher',
    designation: 'Assistant Teacher',
    joiningDate: getDhakaTodayIso(),
    phone: '',
    email: '',
    baseSalary: '20000',
  });
  const [roleForm, setRoleForm] = useState({ email: '', role: 'teacher' });
  const [pickupForm, setPickupForm] = useState({
    studentId: '',
    name: '',
    relationship: 'Mother',
    phone: '',
    nidLast4: '',
  });
  const [diaryForm, setDiaryForm] = useState({
    studentId: '',
    diaryDate: getDhakaTodayIso(),
    activities: '',
    mealNotes: '',
    napNotes: '',
    teacherComments: '',
  });
  const [subForm, setSubForm] = useState({
    classId: '',
    name: '',
    nameBn: '',
    code: '101',
    groupName: 'general',
    subjectType: 'compulsory',
  });

  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const t = TRANSLATIONS[lang];
  const isPrincipal = schoolRole === 'principal' || schoolRole === 'super_admin_support';
  const canEditStaff = isPrincipal || schoolRole === 'office_admin';

  const loadData = useCallback(async () => {
    setError('');
    try {
      if (mode === 'staff') {
        const res = await schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/staff`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load staff.');
        setStaff(data.staff ?? []);
        setPayroll(data.payroll ?? []);
        setUserRoles(data.userRoles ?? []);
      } else if (mode === 'kindergarten') {
        const [kgRes, stuRes] = await Promise.all([
          schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/kindergarten`),
          schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/students`),
        ]);
        const kgData = await kgRes.json();
        const stuData = await stuRes.json();
        setPickups(kgData.authorizedPickups ?? []);
        setPickupLogs(kgData.pickupLogs ?? []);
        setDiaries(kgData.diaries ?? []);
        setStudents(stuData.students ?? []);
        if (stuData.students?.length) {
          const sid = String(stuData.students[0].id);
          setPickupForm((p) => (p.studentId ? p : { ...p, studentId: sid }));
          setDiaryForm((p) => (p.studentId ? p : { ...p, studentId: sid }));
        }
      } else {
        const res = await schoolFetch(
          schoolId,
          schoolRole,
          `/api/schools/${schoolId}/academic/overview`,
        );
        const data = await res.json();
        setClasses(data.classes ?? []);
        setSubjects(data.subjects ?? []);
        setSettings(data.settings);
        if (data.classes?.length && !subForm.classId) {
          setSubForm((p) => ({ ...p, classId: String(data.classes[0].id) }));
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load module.');
    }
  }, [schoolId, schoolRole, mode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/staff`, {
        method: 'POST',
        body: JSON.stringify({ ...staffForm, baseSalary: Number(staffForm.baseSalary) }),
      });
      if (!res.ok) throw new Error('Failed to add staff.');
      setStaffForm({
        nameEn: '',
        roleType: 'teacher',
        designation: 'Assistant Teacher',
        joiningDate: getDhakaTodayIso(),
        phone: '',
        email: '',
        baseSalary: '20000',
      });
      setFeedback('Staff member added.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error adding staff.');
    }
  };

  const handleAssignRole = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/users/roles`, {
        method: 'POST',
        body: JSON.stringify(roleForm),
      });
      if (!res.ok) throw new Error('Failed to assign role.');
      setRoleForm({ email: '', role: 'teacher' });
      setFeedback('Role permission granted for user email.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Role error.');
    }
  };

  const handleGeneratePayroll = async () => {
    const res = await schoolFetch(
      schoolId,
      schoolRole,
      `/api/schools/${schoolId}/payroll/generate`,
      {
        method: 'POST',
        body: JSON.stringify({ monthLabel: 'December 2026' }),
      },
    );
    const data = await res.json();
    if (res.ok) {
      setFeedback(`Generated ${data.generatedCount} salary record(s) for December 2026.`);
      await loadData();
    }
  };

  const handlePaySalary = async (id: number) => {
    await schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/payroll/${id}/pay`, {
      method: 'PATCH',
    });
    await loadData();
  };

  const handleAddPickup = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await schoolFetch(
      schoolId,
      schoolRole,
      `/api/schools/${schoolId}/kindergarten/pickups`,
      {
        method: 'POST',
        body: JSON.stringify({ ...pickupForm, studentId: Number(pickupForm.studentId) }),
      },
    );
    if (res.ok) {
      setPickupForm((p) => ({ ...p, name: '', phone: '', nidLast4: '' }));
      setFeedback('Authorized pickup person added.');
      await loadData();
    }
  };

  const handleLogCheckout = async (p: { studentId: number; id: number; name: string }) => {
    const res = await schoolFetch(
      schoolId,
      schoolRole,
      `/api/schools/${schoolId}/kindergarten/pickup-logs`,
      {
        method: 'POST',
        body: JSON.stringify({
          studentId: p.studentId,
          pickupPersonId: p.id,
          pickupPersonName: p.name,
          actionType: 'check_out',
        }),
      },
    );
    if (res.ok) {
      setFeedback(`Child check-out verified for ${p.name}.`);
      await loadData();
    }
  };

  const handleAddDiary = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await schoolFetch(
      schoolId,
      schoolRole,
      `/api/schools/${schoolId}/kindergarten/diaries`,
      {
        method: 'POST',
        body: JSON.stringify({ ...diaryForm, studentId: Number(diaryForm.studentId) }),
      },
    );
    if (res.ok) {
      setDiaryForm((p) => ({ ...p, activities: '', mealNotes: '', napNotes: '', teacherComments: '' }));
      setFeedback('Daily student diary saved.');
      await loadData();
    }
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await schoolFetch(
      schoolId,
      schoolRole,
      `/api/schools/${schoolId}/academic/subjects`,
      {
        method: 'POST',
        body: JSON.stringify({ ...subForm, classId: Number(subForm.classId) }),
      },
    );
    if (res.ok) {
      setSubForm((p) => ({ ...p, name: '', nameBn: '' }));
      setFeedback('Subject added to curriculum.');
      await loadData();
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    const res = await schoolFetch(
      schoolId,
      schoolRole,
      `/api/schools/${schoolId}/academic/settings`,
      {
        method: 'PATCH',
        body: JSON.stringify(settings),
      },
    );
    if (res.ok) {
      setFeedback('School settings updated.');
    }
  };

  if (mode === 'staff') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">{t.staff}</h1>
            <p className="text-xs text-slate-500">
              Teachers, administrative staff, monthly payroll sheets, and RBAC user permissions.
            </p>
          </div>
          {(isPrincipal || schoolRole === 'accountant') && (
            <button
              type="button"
              onClick={handleGeneratePayroll}
              className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              Generate December Salary Sheet
            </button>
          )}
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

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {canEditStaff && (
            <form
              onSubmit={handleAddStaff}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
            >
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-emerald-800" />
                Add Teacher / Staff
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  value={staffForm.nameEn}
                  onChange={(e) => setStaffForm({ ...staffForm, nameEn: e.target.value })}
                  placeholder="Full Name *"
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <select
                  value={staffForm.roleType}
                  onChange={(e) => setStaffForm({ ...staffForm, roleType: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                >
                  <option value="teacher">Teacher</option>
                  <option value="employee">Staff / Employee</option>
                </select>
                <input
                  value={staffForm.designation}
                  onChange={(e) => setStaffForm({ ...staffForm, designation: e.target.value })}
                  placeholder="Designation"
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <input
                  type="number"
                  value={staffForm.baseSalary}
                  onChange={(e) => setStaffForm({ ...staffForm, baseSalary: e.target.value })}
                  placeholder="Salary (৳)"
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono"
                />
                <input
                  value={staffForm.phone}
                  onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })}
                  placeholder="Phone"
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <input
                  type="email"
                  value={staffForm.email}
                  onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                  placeholder="Google Email"
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-emerald-800 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                Save Staff Member
              </button>
            </form>
          )}

          {canEditStaff && (
            <form
              onSubmit={handleAssignRole}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
            >
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Shield className="w-4 h-4 text-emerald-800" />
                Assign Portal Access Role (RBAC)
              </h2>
              <p className="text-xs text-slate-500">
                Grant a Google account scoped access to this school as Principal, Office Admin,
                Accountant, Teacher, Guardian, or High School Student.
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  required
                  type="email"
                  value={roleForm.email}
                  onChange={(e) => setRoleForm({ ...roleForm, email: e.target.value })}
                  placeholder="user@gmail.com"
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <select
                  value={roleForm.role}
                  onChange={(e) => setRoleForm({ ...roleForm, role: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                >
                  <option value="teacher">Teacher</option>
                  <option value="office_admin">Office Admin</option>
                  <option value="accountant">Accountant</option>
                  <option value="principal">Principal</option>
                  <option value="guardian">Guardian</option>
                  <option value="student">Student (High School)</option>
                </select>
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white cursor-pointer"
                >
                  Grant Access
                </button>
              </div>
              <div className="divide-y divide-slate-100 text-xs max-h-32 overflow-y-auto pt-1">
                {userRoles.map((ur) => (
                  <div key={ur.id} className="py-1.5 flex items-center justify-between">
                    <span>
                      {ur.email} · <strong className="capitalize">{ur.role.replace('_', ' ')}</strong>
                    </span>
                    {isPrincipal && (
                      <button
                        type="button"
                        onClick={async () => {
                          await schoolFetch(
                            schoolId,
                            schoolRole,
                            `/api/schools/${schoolId}/users/roles/${ur.id}`,
                            { method: 'DELETE' },
                          );
                          await loadData();
                        }}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </form>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
            Staff Directory & Monthly Payroll
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">Code</th>
                  <th className="px-4 py-2.5">Name & Designation</th>
                  <th className="px-4 py-2.5 text-right">Base Salary</th>
                  <th className="px-4 py-2.5">Latest Payroll</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staff.map((st) => {
                  const pay = payroll.find((p) => p.staffId === st.id);
                  return (
                    <tr key={st.id}>
                      <td className="px-4 py-2.5 font-mono">{st.staffCode}</td>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900">{st.nameEn}</div>
                        <div className="text-slate-500">{st.designation}</div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatBdt(st.baseSalary, lang)}
                      </td>
                      <td className="px-4 py-2.5">
                        {pay ? (
                          <span
                            className={
                              pay.paymentStatus === 'paid' ? 'text-emerald-700 font-medium' : 'text-amber-700'
                            }
                          >
                            {pay.monthLabel}: {pay.paymentStatus}
                          </span>
                        ) : (
                          'Not generated'
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {pay && pay.paymentStatus === 'pending' && (isPrincipal || schoolRole === 'accountant') && (
                          <button
                            type="button"
                            onClick={() => handlePaySalary(pay.id)}
                            className="inline-flex items-center gap-1 rounded bg-emerald-800 px-2.5 py-1 text-xs text-white cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            Mark Paid
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'kindergarten') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.kindergartenCare}</h1>
          <p className="text-xs text-slate-500">
            Authorized child pickup verification logs and daily meal, nap, and activity diaries.
          </p>
        </div>

        {feedback && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
            {feedback}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Authorized Pickup Registration */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900">Child Pickup Safety & Check-Out</h2>
            <form onSubmit={handleAddPickup} className="grid grid-cols-2 gap-2.5 text-xs">
              <select
                required
                value={pickupForm.studentId}
                onChange={(e) => setPickupForm({ ...pickupForm, studentId: e.target.value })}
                className="col-span-2 rounded-lg border border-slate-300 px-3 py-1.5"
              >
                {students.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.nameEn} ({st.studentCode})
                  </option>
                ))}
              </select>
              <input
                required
                value={pickupForm.name}
                onChange={(e) => setPickupForm({ ...pickupForm, name: e.target.value })}
                placeholder="Authorized Person Name *"
                className="rounded-lg border border-slate-300 px-3 py-1.5"
              />
              <input
                required
                value={pickupForm.relationship}
                onChange={(e) => setPickupForm({ ...pickupForm, relationship: e.target.value })}
                placeholder="Relationship (e.g., Mother)"
                className="rounded-lg border border-slate-300 px-3 py-1.5"
              />
              <input
                required
                value={pickupForm.phone}
                onChange={(e) => setPickupForm({ ...pickupForm, phone: e.target.value })}
                placeholder="Phone *"
                className="rounded-lg border border-slate-300 px-3 py-1.5"
              />
              <button
                type="submit"
                className="rounded-lg bg-emerald-800 text-white font-semibold py-1.5 cursor-pointer"
              >
                Authorize Person
              </button>
            </form>

            <div className="divide-y divide-slate-100 text-xs">
              {pickups.map((p) => (
                <div key={p.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">
                      {p.name} ({p.relationship})
                    </div>
                    <div className="text-slate-500">
                      Child: {p.studentName} · {p.phone}
                    </div>
                  </div>
                  {schoolRole !== 'guardian' && (
                    <button
                      type="button"
                      onClick={() => handleLogCheckout(p)}
                      className="rounded-md border border-emerald-700/30 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-900 cursor-pointer"
                    >
                      Verify Check-Out
                    </button>
                  )}
                </div>
              ))}
            </div>

            {pickupLogs.length > 0 && (
              <div className="border-t border-slate-200 pt-3 space-y-1 text-xs">
                <p className="font-semibold text-slate-700">Recent Check-Out Logs</p>
                {pickupLogs.slice(0, 4).map((l) => (
                  <div key={l.id} className="text-slate-600">
                    {l.studentName} picked up by <strong>{l.pickupPersonName}</strong> · Verified by{' '}
                    {l.verifiedByStaffName} ({formatDhakaDate(l.loggedAt, lang)})
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Daily Student Diary */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900">Daily Student Diary</h2>
            {schoolRole !== 'guardian' && (
              <form onSubmit={handleAddDiary} className="space-y-2.5 text-xs">
                <select
                  required
                  value={diaryForm.studentId}
                  onChange={(e) => setDiaryForm({ ...diaryForm, studentId: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5"
                >
                  {students.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.nameEn}
                    </option>
                  ))}
                </select>
                <input
                  required
                  value={diaryForm.activities}
                  onChange={(e) => setDiaryForm({ ...diaryForm, activities: e.target.value })}
                  placeholder="Today's activities *"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={diaryForm.mealNotes}
                    onChange={(e) => setDiaryForm({ ...diaryForm, mealNotes: e.target.value })}
                    placeholder="Meal / Tiffin notes"
                    className="rounded-lg border border-slate-300 px-3 py-1.5"
                  />
                  <input
                    value={diaryForm.napNotes}
                    onChange={(e) => setDiaryForm({ ...diaryForm, napNotes: e.target.value })}
                    placeholder="Nap / Rest notes"
                    className="rounded-lg border border-slate-300 px-3 py-1.5"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-800 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
                >
                  Save Daily Diary
                </button>
              </form>
            )}

            <div className="divide-y divide-slate-100 text-xs">
              {diaries.map((d) => (
                <div key={d.id} className="py-2.5 space-y-1">
                  <div className="flex justify-between font-semibold text-slate-900">
                    <span>{d.studentName}</span>
                    <span className="font-mono text-slate-500">{d.diaryDate}</span>
                  </div>
                  <p className="text-slate-700">{d.activities}</p>
                  <p className="text-slate-500">
                    Meal: {d.mealNotes || '—'} · Nap: {d.napNotes || '—'}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Academics & School Settings Mode
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">{t.academics} & {t.settings}</h1>
        <p className="text-xs text-slate-500">
          Configure classes, compulsory/optional/4th subjects, SMS provider, and grading behavior.
        </p>
      </div>

      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Subject & Group Configuration</h2>
          <form onSubmit={handleAddSubject} className="grid grid-cols-2 gap-2.5 text-xs">
            <select
              value={subForm.classId}
              onChange={(e) => setSubForm({ ...subForm, classId: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-1.5"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              required
              value={subForm.name}
              onChange={(e) => setSubForm({ ...subForm, name: e.target.value })}
              placeholder="Subject Name *"
              className="rounded-lg border border-slate-300 px-3 py-1.5"
            />
            <select
              value={subForm.groupName}
              onChange={(e) => setSubForm({ ...subForm, groupName: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-1.5"
            >
              <option value="general">General (All Groups)</option>
              <option value="science">Science</option>
              <option value="business_studies">Business Studies</option>
              <option value="humanities">Humanities</option>
            </select>
            <select
              value={subForm.subjectType}
              onChange={(e) => setSubForm({ ...subForm, subjectType: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-1.5"
            >
              <option value="compulsory">Compulsory</option>
              <option value="optional">Optional</option>
              <option value="fourth">4th Subject (GPA Bonus)</option>
            </select>
            <button
              type="submit"
              className="col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-800 py-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Subject
            </button>
          </form>

          <div className="divide-y divide-slate-100 text-xs max-h-56 overflow-y-auto">
            {subjects.map((s) => (
              <div key={s.id} className="py-2 flex justify-between">
                <span className="font-medium text-slate-900">
                  {s.code} · {s.name}
                </span>
                <span className="text-slate-500 capitalize">
                  {s.groupName.replace('_', ' ')} · {s.subjectType}
                </span>
              </div>
            ))}
          </div>
        </div>

        {settings && (
          <form
            onSubmit={handleSaveSettings}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs"
          >
            <h2 className="text-sm font-bold text-slate-900">School Configuration & Integrations</h2>
            <label className="block font-medium text-slate-700">
              SMS Provider Integration
              <select
                value={settings.smsProvider}
                onChange={(e) => setSettings({ ...settings, smsProvider: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              >
                <option value="none">Not Configured (In-App Notifications Only)</option>
                <option value="ssl_wireless">SSL Wireless Bangladesh (Test Mode)</option>
                <option value="bulksms_bd">BulkSMSBD (Test Mode)</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={settings.smsEnabled}
                onChange={(e) => setSettings({ ...settings, smsEnabled: e.target.checked })}
              />
              Enable SMS Gateway (requires API key in server environment)
            </label>
            <label className="flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={settings.enableKindergartenNumericMarks}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    enableKindergartenNumericMarks: e.target.checked,
                  })
                }
              />
              Enable optional numeric marks alongside Kindergarten skill evaluations
            </label>
            <button
              type="submit"
              className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              Save School Settings
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
