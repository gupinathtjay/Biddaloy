import React, { useCallback, useEffect, useState } from 'react';
import { Building2, CheckCircle2, Lock, Plus, RefreshCw, ShieldAlert } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatBdt, formatDhakaDate, type Language } from '../lib/i18n.ts';
import type { SchoolRecord, SubscriptionPlan } from '../types/sms.ts';

interface PlatformStats {
  totalSchools: number;
  activeSchools: number;
  suspendedSchools: number;
  totalStudentsPlatform: number;
  totalUsersPlatform: number;
  monthlySubscriptionRevenueBdt: number;
}

interface AuditLogEntry {
  id: number;
  schoolId: number | null;
  actorEmail: string;
  action: string;
  resourceType: string;
  reason: string;
  createdAt: string;
}

interface SuperAdminConsoleProps {
  lang: Language;
  onEnterSchoolWithSupport: (schoolId: number, role: 'principal') => void;
  onRefreshSession: () => Promise<void>;
}

export const SuperAdminConsole: React.FC<SuperAdminConsoleProps> = ({
  lang,
  onEnterSchoolWithSupport,
  onRefreshSession,
}) => {
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [schools, setSchools] = useState<SchoolRecord[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');
  const [tab, setTab] = useState<'schools' | 'plans' | 'audit'>('schools');

  // Register new school modal state
  const [showNewSchool, setShowNewSchool] = useState(false);
  const [schoolForm, setSchoolForm] = useState({
    name: '',
    nameBn: '',
    schoolType: 'combined',
    eiin: '',
    address: '',
    phone: '',
    planCode: 'standard',
  });

  // Support reason gate modal
  const [supportSchool, setSupportSchool] = useState<SchoolRecord | null>(null);
  const [supportReason, setSupportReason] = useState('');

  // Plan price edit
  const [editingPlanId, setEditingPlanId] = useState<number | null>(null);
  const [editPriceBdt, setEditPriceBdt] = useState('');
  const [editStudentLimit, setEditStudentLimit] = useState('');

  const loadPlatformData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [statsRes, auditRes] = await Promise.all([
        authFetch('/api/platform/stats'),
        authFetch('/api/platform/audit-logs'),
      ]);
      if (!statsRes.ok) throw new Error('Failed to load platform statistics.');
      const data = await statsRes.json();
      setStats(data.stats);
      setSchools(data.schools ?? []);
      setPlans(data.plans ?? []);
      if (auditRes.ok) {
        const aData = await auditRes.json();
        setAuditLogs(aData.auditLogs ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load platform console.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPlatformData();
  }, [loadPlatformData]);

  const handleBootstrapSamples = async () => {
    setNoticeMsg('');
    setError('');
    try {
      const res = await authFetch('/api/platform/bootstrap-samples', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to provision sample schools.');
      setNoticeMsg(data.message);
      await loadPlatformData();
      await onRefreshSession();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to provision sample schools.');
    }
  };

  const handleRegisterSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await authFetch('/api/schools', {
        method: 'POST',
        body: JSON.stringify(schoolForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to register school.');
      setShowNewSchool(false);
      setSchoolForm({
        name: '',
        nameBn: '',
        schoolType: 'combined',
        eiin: '',
        address: '',
        phone: '',
        planCode: 'standard',
      });
      setNoticeMsg(`School "${data.school.name}" registered and initialized.`);
      await loadPlatformData();
      await onRefreshSession();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration error.');
    }
  };

  const handleToggleSchoolStatus = async (school: SchoolRecord, nextStatus: string) => {
    try {
      const res = await authFetch(`/api/platform/schools/${school.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) throw new Error('Failed to update school status.');
      await loadPlatformData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const handleSupportAccessSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supportSchool) return;
    setError('');
    try {
      const res = await authFetch('/api/platform/support-access', {
        method: 'POST',
        body: JSON.stringify({ schoolId: supportSchool.id, reason: supportReason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Support authorization failed.');
      const targetId = supportSchool.id;
      setSupportSchool(null);
      setSupportReason('');
      onEnterSchoolWithSupport(targetId, 'principal');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Support authorization failed.');
    }
  };

  const handleSavePlan = async (planId: number) => {
    try {
      const res = await authFetch(`/api/platform/plans/${planId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          priceBdt: Number(editPriceBdt),
          studentLimit: Number(editStudentLimit),
        }),
      });
      if (!res.ok) throw new Error('Failed to update plan pricing.');
      setEditingPlanId(null);
      await loadPlatformData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Plan update failed.');
    }
  };

  if (loading && !stats) {
    return <div className="p-8 text-sm text-slate-500">Loading platform console...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {lang === 'bn' ? 'সুপার অ্যাডমিন প্ল্যাটফর্ম কনসোল' : 'Super Admin Platform Console'}
          </h1>
          <p className="text-sm text-slate-500">
            {lang === 'bn'
              ? 'মাল্টি-টেন্যান্ট স্কুল, সাবস্ক্রিপশন প্ল্যান ও নিরাপত্তা অডিট নিয়ন্ত্রণ'
              : 'Multi-tenant school provisioning, configurable SaaS pricing, and support audit trail.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleBootstrapSamples}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Create Sample KG & High School
          </button>
          <button
            type="button"
            onClick={() => setShowNewSchool(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Register New School
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}
      {noticeMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{noticeMsg}</span>
        </div>
      )}

      {/* Platform KPI Strip */}
      {stats && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Total Schools</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {stats.totalSchools}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {stats.activeSchools} active · {stats.suspendedSchools} suspended
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Platform Students</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {stats.totalStudentsPlatform}
            </p>
            <p className="mt-1 text-xs text-slate-500">Isolated across tenants</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Subscription Revenue</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-800">
              {formatBdt(stats.monthlySubscriptionRevenueBdt, lang)}
            </p>
            <p className="mt-1 text-xs text-slate-500">Paid active plans</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Platform Users</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {stats.totalUsersPlatform}
            </p>
            <p className="mt-1 text-xs text-slate-500">Verified accounts</p>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setTab('schools')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
            tab === 'schools' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Registered Schools ({schools.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('plans')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
            tab === 'plans' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Configurable Plans ({plans.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('audit')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
            tab === 'audit' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Security & Support Audit ({auditLogs.length})
        </button>
      </div>

      {tab === 'schools' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {schools.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <Building2 className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-900">No schools registered yet</p>
              <p className="text-xs text-slate-500">
                Register a new school or provision sample Kindergarten & High School institutions.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">School & EIIN</th>
                    <th className="px-4 py-3 font-semibold">Configuration</th>
                    <th className="px-4 py-3 font-semibold text-right">Student Limit</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {schools.map((sch) => (
                    <tr key={sch.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{sch.name}</div>
                        <div className="text-slate-500">
                          {sch.nameBn || sch.code} · EIIN: {sch.eiin || 'N/A'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 capitalize">
                        {sch.schoolType.replace('_', ' ')}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                        {sch.studentLimit}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-medium ${
                            sch.status === 'active'
                              ? 'text-emerald-700'
                              : sch.status === 'suspended'
                                ? 'text-amber-700'
                                : 'text-red-700'
                          }`}
                        >
                          {sch.status === 'active'
                            ? 'Active'
                            : sch.status === 'suspended'
                              ? 'Suspended'
                              : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSupportSchool(sch)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <Lock className="w-3 h-3" />
                          Audited Support Access
                        </button>
                        {sch.status === 'active' ? (
                          <button
                            type="button"
                            onClick={() => handleToggleSchoolStatus(sch, 'suspended')}
                            className="rounded-md border border-amber-200 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-50 cursor-pointer"
                          >
                            Suspend
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleToggleSchoolStatus(sch, 'active')}
                            className="rounded-md border border-emerald-200 px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-50 cursor-pointer"
                          >
                            Activate
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'plans' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {plans.map((plan) => (
            <div key={plan.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div>
                <p className="text-xs font-medium text-slate-500 uppercase">{plan.code}</p>
                <h3 className="text-base font-bold text-slate-900">{plan.name}</h3>
                <p className="text-xs text-slate-500">{plan.nameBn}</p>
              </div>

              {editingPlanId === plan.id ? (
                <div className="space-y-2">
                  <label className="block text-xs text-slate-600">
                    Price (BDT)
                    <input
                      type="number"
                      value={editPriceBdt}
                      onChange={(e) => setEditPriceBdt(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono"
                    />
                  </label>
                  <label className="block text-xs text-slate-600">
                    Student Limit
                    <input
                      type="number"
                      value={editStudentLimit}
                      onChange={(e) => setEditStudentLimit(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono"
                    />
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleSavePlan(plan.id)}
                      className="rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
                    >
                      Save Pricing
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingPlanId(null)}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-baseline gap-1">
                    <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                      {formatBdt(plan.priceBdt, lang)}
                    </span>
                    <span className="text-xs text-slate-500">/ {plan.billingCycle}</span>
                  </div>
                  <p className="text-xs text-slate-600 font-mono tabular-nums">
                    Limit: up to {plan.studentLimit} students
                  </p>
                  <ul className="space-y-1 text-xs text-slate-600 border-t border-slate-100 pt-3">
                    {plan.featuresJson.map((f, i) => (
                      <li key={i}>• {f}</li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPlanId(plan.id);
                      setEditPriceBdt(String(plan.priceBdt));
                      setEditStudentLimit(String(plan.studentLimit));
                    }}
                    className="w-full rounded-lg border border-slate-200 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Configure Price & Limit
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Timestamp</th>
                  <th className="px-4 py-3 font-semibold">Actor</th>
                  <th className="px-4 py-3 font-semibold">Action</th>
                  <th className="px-4 py-3 font-semibold">Reason / Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500">
                      {formatDhakaDate(log.createdAt, lang)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-800">{log.actorEmail}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-900">{log.action}</td>
                    <td className="px-4 py-2.5 text-slate-600">{log.reason || log.resourceType}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Register New School */}
      {showNewSchool && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleRegisterSchool}
            className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl border border-slate-200 space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900">Register New Educational Institution</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-slate-700">
                School Name (English) *
                <input
                  required
                  value={schoolForm.name}
                  onChange={(e) => setSchoolForm({ ...schoolForm, name: e.target.value })}
                  placeholder="e.g., Banani Model School"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                School Name (বাংলা)
                <input
                  value={schoolForm.nameBn}
                  onChange={(e) => setSchoolForm({ ...schoolForm, nameBn: e.target.value })}
                  placeholder="বনানী মডেল স্কুল"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Configuration Type
                <select
                  value={schoolForm.schoolType}
                  onChange={(e) => setSchoolForm({ ...schoolForm, schoolType: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="kindergarten">Kindergarten (Play Group – Class 5)</option>
                  <option value="high_school">High School (Class 6 – Class 10)</option>
                  <option value="combined">Combined (Play Group – Class 10)</option>
                </select>
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Subscription Plan
                <select
                  value={schoolForm.planCode}
                  onChange={(e) => setSchoolForm({ ...schoolForm, planCode: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.code}>
                      {p.name} ({formatBdt(p.priceBdt, lang)})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-medium text-slate-700">
                EIIN Number
                <input
                  value={schoolForm.eiin}
                  onChange={(e) => setSchoolForm({ ...schoolForm, eiin: e.target.value })}
                  placeholder="108412"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Contact Phone
                <input
                  value={schoolForm.phone}
                  onChange={(e) => setSchoolForm({ ...schoolForm, phone: e.target.value })}
                  placeholder="017XXXXXXXX"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
            </div>
            <label className="block text-xs font-medium text-slate-700">
              Campus Address
              <input
                value={schoolForm.address}
                onChange={(e) => setSchoolForm({ ...schoolForm, address: e.target.value })}
                placeholder="Dhaka, Bangladesh"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewSchool(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 cursor-pointer"
              >
                Create & Provision School
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Super Admin Audited Support Access Gate */}
      {supportSchool && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSupportAccessSubmit}
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl border border-slate-200 space-y-4"
          >
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Authorized Support Access Required
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Super Administrators cannot view sensitive student records at{' '}
                  <strong>{supportSchool.name}</strong> without recording a support ticket or
                  authorized reason in the immutable audit log.
                </p>
              </div>
            </div>
            <label className="block text-xs font-medium text-slate-700">
              Authorized Support Reason (minimum 10 characters) *
              <textarea
                required
                minLength={10}
                rows={3}
                value={supportReason}
                onChange={(e) => setSupportReason(e.target.value)}
                placeholder="e.g., Ticket #402: Assisting Principal with Class 9 tabulation configuration"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSupportSchool(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 cursor-pointer"
              >
                Log Reason & Enter School
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
