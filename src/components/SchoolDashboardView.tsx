import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { schoolFetch } from '../lib/firebase.ts';
import { formatBdt, formatDhakaDate, getDhakaTodayIso, type Language, TRANSLATIONS } from '../lib/i18n.ts';
import type { AcademicSession, SchoolClass, SchoolRecord } from '../types/sms.ts';

interface DashboardData {
  school: SchoolRecord;
  sessions: AcademicSession[];
  classes: SchoolClass[];
  kpis: {
    totalStudents: number;
    pendingAdmissions: number;
    totalTeachers: number;
    totalEmployees: number;
    selectedDate: string;
    presentToday: number;
    absentToday: number;
    markedToday: number;
    attendancePercentage: number;
    totalFeesCollected: number;
    outstandingFees: number;
    totalExpenses: number;
  };
  charts: {
    monthlyAttendance: { month: string; rate: number; present: number; total: number }[];
    monthlyFinance: { month: string; collected: number; expense: number }[];
    classDistribution: { name: string; nameBn: string; students: number }[];
    admissionTrend: { month: string; admissions: number }[];
  };
  recentAdmissions: { id: number; studentCode: string; nameEn: string; nameBn: string; status: string; createdAt: string }[];
  upcomingExaminations: { id: number; name: string; examType: string; startDate: string; isPublished: boolean }[];
  recentNotices: { id: number; title: string; titleBn: string; category: string; createdAt: string; isEmergency: boolean }[];
}

interface SchoolDashboardViewProps {
  schoolId: number;
  schoolRole: string;
  lang: Language;
  onNavigate: (tab: string) => void;
}

export const SchoolDashboardView: React.FC<SchoolDashboardViewProps> = ({
  schoolId,
  schoolRole,
  lang,
  onNavigate,
}) => {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dateFilter, setDateFilter] = useState(getDhakaTodayIso());
  const [sessionFilter, setSessionFilter] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const t = TRANSLATIONS[lang];

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ date: dateFilter });
      if (sessionFilter) qs.set('sessionId', sessionFilter);
      if (classFilter) qs.set('classId', classFilter);
      const res = await schoolFetch(
        schoolId,
        schoolRole,
        `/api/schools/${schoolId}/dashboard?${qs.toString()}`,
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Failed to load dashboard');
      setData(body);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dashboard unavailable.');
    } finally {
      setLoading(false);
    }
  }, [schoolId, schoolRole, dateFilter, sessionFilter, classFilter]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-slate-200/70 animate-pulse" />
          ))}
        </div>
        <div className="h-64 rounded-xl bg-slate-200/70 animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        {error}
      </div>
    );
  }

  if (!data) return null;

  const { kpis, charts } = data;

  return (
    <div className="space-y-6">
      {/* Header + Filter Controls */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {lang === 'bn' && data.school.nameBn ? data.school.nameBn : data.school.name}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {data.school.schoolType.replace('_', ' ')} · EIIN {data.school.eiin || '—'} ·{' '}
            <span className="capitalize">{schoolRole.replace('_', ' ')}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter by date"
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-mono text-slate-700"
          />
          <select
            value={sessionFilter}
            onChange={(e) => setSessionFilter(e.target.value)}
            aria-label="Filter by academic session"
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700"
          >
            <option value="">Current Session</option>
            {data.sessions.map((s) => (
              <option key={s.id} value={s.id}>
                Session {s.name}
              </option>
            ))}
          </select>
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label="Filter by class"
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700"
          >
            <option value="">All Classes</option>
            {data.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {lang === 'bn' && c.nameBn ? c.nameBn : c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{t.totalStudents}</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {kpis.totalStudents}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {kpis.totalTeachers} {t.totalTeachers} · {kpis.totalEmployees} {t.totalEmployees}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{t.attendanceRate}</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-800">
            {kpis.attendancePercentage}%
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {kpis.presentToday} {t.presentToday} · {kpis.absentToday} {t.absentToday}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{t.feesCollected}</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatBdt(kpis.totalFeesCollected, lang)}
          </p>
          <p className="mt-1 text-xs text-amber-700 font-mono tabular-nums">
            {t.outstandingFees}: {formatBdt(kpis.outstandingFees, lang)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{t.totalExpenses}</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatBdt(kpis.totalExpenses, lang)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {kpis.pendingAdmissions} pending admissions
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">
            Monthly Attendance Rate (%)
          </h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={charts.monthlyAttendance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="rate"
                  stroke="#0f5132"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">
            Monthly Fee Collection vs Expenses (৳)
          </h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.monthlyFinance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="collected" name="Collected (৳)" fill="#0f5132" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expense" name="Expenses (৳)" fill="#d97706" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">
            Class-wise Student Distribution
          </h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.classDistribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="students" name="Students" fill="#1e293b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">
            Student Admission Trend
          </h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={charts.admissionTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="admissions"
                  stroke="#0284c7"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom 3-Column Feed: Recent Admissions, Upcoming Exams, Notices */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Recent Admissions</h3>
            <button
              type="button"
              onClick={() => onNavigate('admissions')}
              className="text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
            >
              View all
            </button>
          </div>
          {data.recentAdmissions.length === 0 ? (
            <p className="text-xs text-slate-500">{t.noRecords}</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-xs">
              {data.recentAdmissions.map((st) => (
                <li key={st.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium text-slate-900">{st.nameEn}</div>
                    <div className="text-slate-500 font-mono">{st.studentCode}</div>
                  </div>
                  <span className="text-slate-600 capitalize">{st.status}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Examinations</h3>
            <button
              type="button"
              onClick={() => onNavigate('exams')}
              className="text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
            >
              Manage
            </button>
          </div>
          {data.upcomingExaminations.length === 0 ? (
            <p className="text-xs text-slate-500">{t.noRecords}</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-xs">
              {data.upcomingExaminations.map((ex) => (
                <li key={ex.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium text-slate-900">{ex.name}</div>
                    <div className="text-slate-500 font-mono">{ex.startDate}</div>
                  </div>
                  <span className={ex.isPublished ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                    {ex.isPublished ? 'Published' : 'Draft'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Recent Notices</h3>
            <button
              type="button"
              onClick={() => onNavigate('notices')}
              className="text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
            >
              All notices
            </button>
          </div>
          {data.recentNotices.length === 0 ? (
            <p className="text-xs text-slate-500">{t.noRecords}</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-xs">
              {data.recentNotices.map((n) => (
                <li key={n.id} className="py-2">
                  <div className="font-medium text-slate-900">
                    {lang === 'bn' && n.titleBn ? n.titleBn : n.title}
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    {n.category} · {formatDhakaDate(n.createdAt, lang)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
