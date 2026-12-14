import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  Baby,
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  CheckSquare,
  CreditCard,
  FileText,
  GraduationCap,
  LogOut,
  Menu,
  Plus,
  Settings,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { auth, authFetch, logOut } from './lib/firebase.ts';
import { type Language, TRANSLATIONS } from './lib/i18n.ts';
import type { RoleMembership, SessionUser } from './types/sms.ts';
import { LoginScreen } from './components/LoginScreen.tsx';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls.tsx';
import { SuperAdminConsole } from './components/SuperAdminConsole.tsx';
import { SchoolDashboardView } from './components/SchoolDashboardView.tsx';
import { StudentsModule } from './components/StudentsModule.tsx';
import { AttendanceModule } from './components/AttendanceModule.tsx';
import { ExaminationsModule } from './components/ExaminationsModule.tsx';
import { FinanceModule } from './components/FinanceModule.tsx';
import { RoutineHomeworkModule } from './components/RoutineHomeworkModule.tsx';
import { NoticesDocumentsModule } from './components/NoticesDocumentsModule.tsx';
import { StaffKindergartenSettingsModule } from './components/StaffKindergartenSettingsModule.tsx';

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseSignedIn, setFirebaseSignedIn] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [memberships, setMemberships] = useState<RoleMembership[]>([]);
  const [activeSchoolId, setActiveSchoolId] = useState<number | null>(null);
  const [activeRole, setActiveRole] = useState<string>('principal');
  const [viewMode, setViewMode] = useState<'platform' | 'school'>('school');
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [lang, setLang] = useState<Language>('en');
  const [queuedOfflineCount, setQueuedOfflineCount] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sessionError, setSessionError] = useState('');

  // Quick register school state when user has no schools yet
  const [quickSchoolName, setQuickSchoolName] = useState('');
  const [quickSchoolType, setQuickSchoolType] = useState('combined');

  const t = TRANSLATIONS[lang];

  const loadSession = useCallback(async () => {
    setSessionError('');
    try {
      const res = await authFetch('/api/me');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load profile.');
      setUser(data.user);
      const mems: RoleMembership[] = data.memberships ?? [];
      setMemberships(mems);

      if (data.user.isSuperAdmin && mems.length === 0) {
        setViewMode('platform');
      } else if (mems.length > 0 && !activeSchoolId) {
        setActiveSchoolId(mems[0].schoolId);
        setActiveRole(mems[0].role);
        setViewMode('school');
      }
    } catch (err) {
      setSessionError(err instanceof Error ? err.message : 'Unable to reach server.');
    }
  }, [activeSchoolId]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseSignedIn(Boolean(fbUser));
      setAuthReady(true);
      if (fbUser) {
        await loadSession();
      } else {
        setUser(null);
        setMemberships([]);
        setActiveSchoolId(null);
      }
    });
    return () => unsub();
  }, [loadSession]);

  const activeMembership = memberships.find(
    (m) => m.schoolId === activeSchoolId && m.role === activeRole,
  ) ?? memberships.find((m) => m.schoolId === activeSchoolId);

  const effectiveRole = activeMembership?.role ?? (user?.isSuperAdmin ? 'super_admin_support' : 'guardian');

  // Role-filtered navigation modules
  const getNavItems = (): NavItem[] => {
    if (viewMode === 'platform') return [];
    const role = effectiveRole;
    const items: NavItem[] = [{ id: 'dashboard', label: t.dashboard, icon: BarChart3 }];

    if (
      role === 'principal' ||
      role === 'office_admin' ||
      role === 'teacher' ||
      role === 'guardian' ||
      role === 'super_admin_support'
    ) {
      items.push({ id: 'admissions', label: role === 'guardian' ? 'My Children' : t.admissions, icon: Users });
    }

    if (role !== 'accountant') {
      items.push({ id: 'attendance', label: t.attendance, icon: CheckSquare });
    }

    if (role !== 'accountant') {
      items.push({ id: 'exams', label: t.exams, icon: GraduationCap });
    }

    if (role === 'principal' || role === 'office_admin' || role === 'accountant' || role === 'guardian' || role === 'super_admin_support') {
      items.push({ id: 'fees', label: t.fees, icon: CreditCard });
    }

    if (role !== 'accountant') {
      items.push({ id: 'routine', label: t.routine, icon: Calendar });
      items.push({ id: 'homework', label: t.homework, icon: BookOpen });
    }

    items.push({ id: 'notices', label: t.notices, icon: Bell });

    if (role !== 'teacher') {
      items.push({ id: 'documents', label: t.documents, icon: FileText });
    }

    if (role === 'principal' || role === 'office_admin' || role === 'accountant' || role === 'super_admin_support') {
      items.push({ id: 'staff', label: t.staff, icon: Shield });
    }

    if (role !== 'accountant' && role !== 'student') {
      items.push({ id: 'kindergarten', label: t.kindergartenCare, icon: Baby });
    }

    if (role === 'principal' || role === 'office_admin' || role === 'super_admin_support') {
      items.push({ id: 'academics', label: t.academics, icon: Settings });
    }

    return items;
  };

  const navItems = getNavItems();

  useEffect(() => {
    if (navItems.length > 0 && !navItems.some((n) => n.id === activeTab)) {
      setActiveTab(navItems[0].id);
    }
  }, [activeRole, activeSchoolId, viewMode]);

  const handleQuickCreateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/schools', {
        method: 'POST',
        body: JSON.stringify({ name: quickSchoolName, schoolType: quickSchoolType }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to register school.');
      setQuickSchoolName('');
      await loadSession();
      setActiveSchoolId(data.school.id);
      setActiveRole('principal');
      setViewMode('school');
    } catch (err) {
      setSessionError(err instanceof Error ? err.message : 'Registration error.');
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-600">
        {t.loading}
      </div>
    );
  }

  if (!firebaseSignedIn) {
    return <LoginScreen lang={lang} onToggleLang={setLang} />;
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <OfflineIndicator lang={lang} queuedCount={queuedOfflineCount} />

      {/* Top Navigation Bar */}
      <header className="no-print sticky top-0 z-30 bg-white border-b border-slate-200 px-4 lg:px-6 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
            aria-label="Toggle navigation"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <span className="text-base font-bold tracking-tight text-emerald-900 whitespace-nowrap shrink-0">
            {t.brand}
          </span>

          {memberships.length > 0 && (
            <select
              value={viewMode === 'platform' ? 'platform' : `${activeSchoolId}:${activeRole}`}
              onChange={(e) => {
                const val = e.target.value;
                if (val === 'platform') {
                  setViewMode('platform');
                } else {
                  const [sid, rl] = val.split(':');
                  setActiveSchoolId(Number(sid));
                  setActiveRole(rl);
                  setViewMode('school');
                  setActiveTab('dashboard');
                }
              }}
              aria-label="Switch school or console"
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 max-w-[220px] truncate"
            >
              {user?.isSuperAdmin && <option value="platform">{t.superAdmin}</option>}
              {memberships.map((m) => (
                <option key={`${m.schoolId}-${m.role}`} value={`${m.schoolId}:${m.role}`}>
                  {m.schoolName} ({m.role.replace('_', ' ')})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {user?.isSuperAdmin && viewMode !== 'platform' && (
            <button
              type="button"
              onClick={() => setViewMode('platform')}
              className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Shield className="w-3.5 h-3.5" />
              {t.superAdmin}
            </button>
          )}

          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`px-2 py-1 text-xs font-medium rounded-md cursor-pointer ${
                lang === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLang('bn')}
              className={`px-2 py-1 text-xs font-medium rounded-md cursor-pointer ${
                lang === 'bn' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              বাংলা
            </button>
          </div>

          <PWAInstallButton lang={lang} />

          <button
            type="button"
            onClick={() => logOut()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t.signOut}</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex">
        {/* Desktop Sidebar */}
        {viewMode === 'school' && activeSchoolId && (
          <aside className="no-print hidden lg:flex w-60 shrink-0 flex-col bg-white border-r border-slate-200 p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer text-left ${
                    isActive
                      ? 'bg-emerald-800 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
            <div className="pt-4 mt-auto border-t border-slate-100 px-3 py-2 text-xs text-slate-500 truncate">
              {user?.email}
            </div>
          </aside>
        )}

        {/* Mobile Slide-Over Menu */}
        {mobileMenuOpen && viewMode === 'school' && activeSchoolId && (
          <div className="fixed inset-0 z-40 lg:hidden flex">
            <div
              className="fixed inset-0 bg-black/40"
              onClick={() => setMobileMenuOpen(false)}
            />
            <nav className="relative z-50 w-64 bg-white h-full p-4 space-y-1 overflow-y-auto">
              <div className="text-xs font-semibold text-slate-500 pb-2 mb-2 border-b border-slate-100">
                {user?.email}
              </div>
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-medium cursor-pointer ${
                      activeTab === item.id
                        ? 'bg-emerald-800 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        )}

        {/* Main Content Viewport */}
        <main className="flex-1 min-w-0 p-4 lg:p-6 pb-20 lg:pb-8 max-w-7xl mx-auto w-full">
          {sessionError && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              {sessionError}
            </div>
          )}

          {viewMode === 'platform' && user?.isSuperAdmin ? (
            <SuperAdminConsole
              lang={lang}
              onRefreshSession={loadSession}
              onEnterSchoolWithSupport={(schoolId, role) => {
                setActiveSchoolId(schoolId);
                setActiveRole(role);
                setViewMode('school');
                setActiveTab('dashboard');
              }}
            />
          ) : !activeSchoolId ? (
            <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-xl p-6 space-y-4 mt-8">
              <h1 className="text-lg font-bold text-slate-900">
                {lang === 'bn' ? 'আপনার স্কুল নিবন্ধন করুন' : 'Register Your School'}
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                Signed in as <strong>{user?.email}</strong>. If you are a teacher, guardian, or
                student, ask your school administrator to assign your email in Staff & Permissions. Or
                register a new school below as Principal.
              </p>
              <form onSubmit={handleQuickCreateSchool} className="space-y-3">
                <input
                  required
                  value={quickSchoolName}
                  onChange={(e) => setQuickSchoolName(e.target.value)}
                  placeholder="School Name (e.g., Greenview Academy, Dhaka)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <select
                  value={quickSchoolType}
                  onChange={(e) => setQuickSchoolType(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="kindergarten">{t.kindergartenLabel}</option>
                  <option value="high_school">{t.highSchoolLabel}</option>
                  <option value="combined">{t.combinedLabel}</option>
                </select>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-800 py-2.5 text-sm font-semibold text-white cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  {t.registerSchool}
                </button>
              </form>
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <SchoolDashboardView
                  schoolId={activeSchoolId}
                  schoolRole={effectiveRole}
                  lang={lang}
                  onNavigate={setActiveTab}
                />
              )}
              {activeTab === 'admissions' && (
                <StudentsModule
                  schoolId={activeSchoolId}
                  schoolRole={effectiveRole}
                  lang={lang}
                />
              )}
              {activeTab === 'attendance' && (
                <AttendanceModule
                  schoolId={activeSchoolId}
                  schoolRole={effectiveRole}
                  lang={lang}
                  onQueueCountChange={setQueuedOfflineCount}
                />
              )}
              {activeTab === 'exams' && (
                <ExaminationsModule
                  schoolId={activeSchoolId}
                  schoolRole={effectiveRole}
                  lang={lang}
                />
              )}
              {activeTab === 'fees' && (
                <FinanceModule
                  schoolId={activeSchoolId}
                  schoolRole={effectiveRole}
                  lang={lang}
                />
              )}
              {activeTab === 'routine' && (
                <RoutineHomeworkModule
                  schoolId={activeSchoolId}
                  schoolRole={effectiveRole}
                  lang={lang}
                  mode="routine"
                />
              )}
              {activeTab === 'homework' && (
                <RoutineHomeworkModule
                  schoolId={activeSchoolId}
                  schoolRole={effectiveRole}
                  lang={lang}
                  mode="homework"
                />
              )}
              {activeTab === 'notices' && (
                <NoticesDocumentsModule
                  schoolId={activeSchoolId}
                  schoolRole={effectiveRole}
                  lang={lang}
                  mode="notices"
                />
              )}
              {activeTab === 'documents' && (
                <NoticesDocumentsModule
                  schoolId={activeSchoolId}
                  schoolRole={effectiveRole}
                  lang={lang}
                  mode="documents"
                />
              )}
              {activeTab === 'staff' && (
                <StaffKindergartenSettingsModule
                  schoolId={activeSchoolId}
                  schoolRole={effectiveRole}
                  lang={lang}
                  mode="staff"
                />
              )}
              {activeTab === 'kindergarten' && (
                <StaffKindergartenSettingsModule
                  schoolId={activeSchoolId}
                  schoolRole={effectiveRole}
                  lang={lang}
                  mode="kindergarten"
                />
              )}
              {activeTab === 'academics' && (
                <StaffKindergartenSettingsModule
                  schoolId={activeSchoolId}
                  schoolRole={effectiveRole}
                  lang={lang}
                  mode="academics"
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (Thumb-Zone Navigation, <= 15% viewport height) */}
      {viewMode === 'school' && activeSchoolId && (
        <nav className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4 h-14">
          {navItems.slice(0, 4).map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
                  isActive ? 'text-emerald-800' : 'text-slate-500'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="truncate max-w-[76px]">{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
