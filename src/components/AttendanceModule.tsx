import React, { useCallback, useEffect, useState } from 'react';
import { Check, CloudUpload, RefreshCw, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import { schoolFetch } from '../lib/firebase.ts';
import { formatDhakaDate, getDhakaTodayIso, type Language, TRANSLATIONS } from '../lib/i18n.ts';
import {
  cacheStudentRoster,
  clearQueuedAttendanceIds,
  enqueueAttendanceRecords,
  getCachedStudentRoster,
  getQueuedAttendanceRecords,
} from '../lib/offlineDb.ts';
import type { SchoolClass, StudentRecord } from '../types/sms.ts';

interface AttendanceModuleProps {
  schoolId: number;
  schoolRole: string;
  lang: Language;
  onQueueCountChange: (count: number) => void;
}

type AttendanceStatus = 'present' | 'absent' | 'late' | 'leave';

export const AttendanceModule: React.FC<AttendanceModuleProps> = ({
  schoolId,
  schoolRole,
  lang,
  onQueueCountChange,
}) => {
  const isOnline = useOnlineStatus();
  const [date, setDate] = useState(getDhakaTodayIso());
  const [period, setPeriod] = useState('daily');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [statusMap, setStatusMap] = useState<Record<number, AttendanceStatus>>({});
  const [syncLogs, setSyncLogs] = useState<
    { id: number; syncedCount: number; conflictCount: number; createdAt: string }[]
  >([]);
  const [queuedCount, setQueuedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const t = TRANSLATIONS[lang];
  const canTakeAttendance =
    schoolRole === 'principal' ||
    schoolRole === 'office_admin' ||
    schoolRole === 'teacher' ||
    schoolRole === 'super_admin_support';

  const refreshQueueCount = useCallback(async () => {
    const queued = await getQueuedAttendanceRecords(schoolId);
    setQueuedCount(queued.length);
    onQueueCountChange(queued.length);
  }, [schoolId, onQueueCountChange]);

  const syncOfflineQueue = useCallback(async () => {
    if (!navigator.onLine) return;
    const queued = await getQueuedAttendanceRecords(schoolId);
    if (queued.length === 0) return;

    try {
      const res = await schoolFetch(
        schoolId,
        schoolRole,
        `/api/schools/${schoolId}/attendance/sync`,
        {
          method: 'POST',
          body: JSON.stringify({
            records: queued,
            deviceInfo: navigator.userAgent.slice(0, 60),
          }),
        },
      );
      const data = await res.json();
      if (res.ok) {
        await clearQueuedAttendanceIds(queued.map((q) => q.id));
        await refreshQueueCount();
        setFeedback(
          `Offline sync complete: ${data.syncedCount} synced, ${data.conflictCount} conflicts skipped safely.`,
        );
      }
    } catch {
      // Remain queued until next reconnect
    }
  }, [schoolId, schoolRole, refreshQueueCount]);

  useEffect(() => {
    refreshQueueCount();
    if (isOnline) {
      syncOfflineQueue();
    }
  }, [isOnline, refreshQueueCount, syncOfflineQueue]);

  const loadAttendanceData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (!navigator.onLine) {
        const cached = await getCachedStudentRoster<StudentRecord>(schoolId);
        setStudents(cached);
        setLoading(false);
        return;
      }

      const [acadRes, stuRes, attRes] = await Promise.all([
        schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/academic/overview`),
        schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/students?status=active`),
        schoolFetch(
          schoolId,
          schoolRole,
          `/api/schools/${schoolId}/attendance?date=${date}&period=${period}`,
        ),
      ]);

      const acadData = await acadRes.json();
      const stuData = await stuRes.json();
      const attData = await attRes.json();

      const classList: SchoolClass[] = acadData.classes ?? [];
      const stuList: StudentRecord[] = stuData.students ?? [];
      setClasses(classList);
      setStudents(stuList);
      await cacheStudentRoster(schoolId, stuList);

      if (!selectedClassId && classList.length > 0) {
        setSelectedClassId(String(classList[0].id));
      }

      const nextMap: Record<number, AttendanceStatus> = {};
      for (const st of stuList) {
        nextMap[st.id] = 'present';
      }
      for (const rec of attData.records ?? []) {
        nextMap[rec.studentId] = rec.status;
      }
      setStatusMap(nextMap);
      setSyncLogs(attData.syncLogs ?? []);
    } catch (err) {
      const cached = await getCachedStudentRoster<StudentRecord>(schoolId);
      if (cached.length > 0) {
        setStudents(cached);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to load attendance.');
      }
    } finally {
      setLoading(false);
    }
  }, [schoolId, schoolRole, date, period]);

  useEffect(() => {
    loadAttendanceData();
  }, [loadAttendanceData]);

  const filteredStudents = students.filter((s) =>
    selectedClassId ? String(s.enrollment?.classId) === selectedClassId : true,
  );

  const markAll = (status: AttendanceStatus) => {
    const updated = { ...statusMap };
    for (const s of filteredStudents) {
      updated[s.id] = status;
    }
    setStatusMap(updated);
  };

  const handleSubmitAttendance = async () => {
    if (filteredStudents.length === 0) return;
    setSubmitting(true);
    setFeedback('');
    setError('');

    const nowIso = new Date().toISOString();
    const payload = filteredStudents.map((s) => {
      const id = `${schoolId}_${s.id}_${date}_${period}_${Date.now()}`;
      return {
        id,
        schoolId,
        classId: s.enrollment?.classId ?? Number(selectedClassId),
        sectionId: s.enrollment?.sectionId ?? null,
        studentId: s.id,
        date,
        period,
        status: statusMap[s.id] ?? 'present',
        clientRecordId: id,
        clientTimestamp: nowIso,
        fromOfflineQueue: !navigator.onLine,
      };
    });

    if (!navigator.onLine) {
      await enqueueAttendanceRecords(payload);
      await refreshQueueCount();
      setFeedback(
        `Saved ${payload.length} attendance records locally in IndexedDB. They will auto-sync when internet returns.`,
      );
      setSubmitting(false);
      return;
    }

    try {
      const res = await schoolFetch(
        schoolId,
        schoolRole,
        `/api/schools/${schoolId}/attendance/sync`,
        {
          method: 'POST',
          body: JSON.stringify({
            records: payload,
            deviceInfo: navigator.userAgent.slice(0, 60),
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Attendance submission failed.');
      setFeedback(`Attendance saved for ${data.syncedCount} student(s).`);
      await loadAttendanceData();
    } catch {
      // Network dropped mid-submit -> queue safely in IndexedDB
      await enqueueAttendanceRecords(payload.map((p) => ({ ...p, fromOfflineQueue: true })));
      await refreshQueueCount();
      setFeedback('Connection interrupted — attendance safely queued offline for auto-sync.');
    } finally {
      setSubmitting(false);
    }
  };

  const presentTotal = filteredStudents.filter((s) => statusMap[s.id] === 'present').length;
  const absentTotal = filteredStudents.filter((s) => statusMap[s.id] === 'absent').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.attendance}</h1>
          <p className="text-xs text-slate-500">
            {lang === 'bn'
              ? 'দৈনিক ও পিরিয়ড-ভিত্তিক হাজিরা এবং অফলাইন অটো-সিঙ্ক সিস্টেম'
              : 'One-click daily & period attendance with IndexedDB offline queue and conflict-safe sync.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isOnline && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800">
              <WifiOff className="w-3.5 h-3.5" />
              Offline Queue Active
            </span>
          )}
          {queuedCount > 0 && isOnline && (
            <button
              type="button"
              onClick={syncOfflineQueue}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3 py-2 text-xs font-medium text-white hover:bg-sky-800 cursor-pointer"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              {t.syncNow} ({queuedCount})
            </button>
          )}
        </div>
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

      {/* Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-medium text-slate-700">
            Date
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1 block rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono"
            />
          </label>
          <label className="text-xs font-medium text-slate-700">
            Class
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="mt-1 block rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            >
              <option value="">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-700">
            Session / Period
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="mt-1 block rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            >
              <option value="daily">Daily Roll Call</option>
              {[1, 2, 3, 4, 5, 6].map((p) => (
                <option key={p} value={String(p)}>
                  Period {p} (High School)
                </option>
              ))}
            </select>
          </label>
        </div>

        {canTakeAttendance && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => markAll('present')}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Mark All Present
            </button>
            <button
              type="button"
              onClick={handleSubmitAttendance}
              disabled={submitting || filteredStudents.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              {submitting ? 'Saving...' : isOnline ? 'Submit Attendance' : 'Save Offline'}
            </button>
          </div>
        )}
      </div>

      {/* Live Summary */}
      <div className="flex items-center gap-6 text-xs text-slate-600 px-1 font-mono tabular-nums">
        <span>Total: {filteredStudents.length}</span>
        <span className="text-emerald-700 font-medium">Present: {presentTotal}</span>
        <span className="text-red-700 font-medium">Absent: {absentTotal}</span>
      </div>

      {/* Attendance Sheet */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-xs text-slate-500">{t.loading}</div>
        ) : filteredStudents.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">{t.noRecords}</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredStudents.map((st) => {
              const cur = statusMap[st.id] ?? 'present';
              return (
                <div
                  key={st.id}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      <span className="font-mono text-slate-500 mr-2">
                        #{st.enrollment?.rollNumber ?? '—'}
                      </span>
                      {st.nameEn} {st.nameBn ? `(${st.nameBn})` : ''}
                    </div>
                    <div className="text-xs text-slate-500 font-mono">
                      {st.studentCode} · {st.enrollment?.className}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    {(['present', 'absent', 'late', 'leave'] as AttendanceStatus[]).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        disabled={!canTakeAttendance}
                        onClick={() => setStatusMap({ ...statusMap, [st.id]: opt })}
                        className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer ${
                          cur === opt
                            ? opt === 'present'
                              ? 'bg-emerald-800 text-white'
                              : opt === 'absent'
                                ? 'bg-red-700 text-white'
                                : opt === 'late'
                                  ? 'bg-amber-600 text-white'
                                  : 'bg-slate-800 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recent Offline Sync Logs */}
      {syncLogs.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            <RefreshCw className="w-3.5 h-3.5 text-emerald-700" />
            <span>Recent Synchronization Logs</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-slate-600">
            {syncLogs.slice(0, 3).map((log) => (
              <div key={log.id} className="border border-slate-100 rounded-lg p-2.5">
                <div className="font-mono tabular-nums text-slate-900">
                  {log.syncedCount} synced · {log.conflictCount} conflicts
                </div>
                <div className="text-slate-500">{formatDhakaDate(log.createdAt, lang)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
