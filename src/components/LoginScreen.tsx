import React, { useState } from 'react';
import { ArrowRight, BookOpenCheck, ShieldCheck, Smartphone } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase.ts';
import { type Language, TRANSLATIONS } from '../lib/i18n.ts';
import { PWAInstallButton } from './PWAControls.tsx';

interface LoginScreenProps {
  lang: Language;
  onToggleLang: (lang: Language) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ lang, onToggleLang }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const t = TRANSLATIONS[lang];

  const handleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in could not be completed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar Contract: 3 clean zones */}
      <header className="flex items-center justify-between gap-8 px-6 py-4 bg-white border-b border-slate-200">
        <span className="text-lg font-bold tracking-tight text-emerald-900 whitespace-nowrap shrink-0">
          {t.brand}
        </span>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <span className="whitespace-nowrap shrink-0">{t.kindergartenLabel}</span>
          <span className="text-slate-300">/</span>
          <span className="whitespace-nowrap shrink-0">{t.highSchoolLabel}</span>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => onToggleLang('en')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                lang === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => onToggleLang('bn')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                lang === 'bn' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              বাংলা
            </button>
          </div>
          <PWAInstallButton lang={lang} />
        </div>
      </header>

      {/* Main Split Frame */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
          <div className="space-y-3">
            <p className="text-xs font-medium text-emerald-800">
              {lang === 'bn'
                ? 'বাংলাদেশ শিক্ষা ব্যবস্থাপনা প্ল্যাটফর্ম · ঢাকা সময় (Asia/Dhaka)'
                : 'Bangladesh Educational Administration · Asia/Dhaka · ৳ BDT'}
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance leading-tight">
              {lang === 'bn'
                ? 'কিন্ডারগার্টেন ও উচ্চ বিদ্যালয়ের জন্য সমন্বিত স্কুল ম্যানেজমেন্ট'
                : 'Unified operations for Kindergarten & High Schools across Bangladesh.'}
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              {lang === 'bn'
                ? 'অফলাইন উপস্থিতি সিঙ্ক, এনসিটিবি জিপিএ ও চতুর্থ বিষয়ের বোনাস হিসাব, নগদ ও বিকাশ ফি লেজার, এবং অভিভাবক ও শিক্ষার্থী পোর্টাল।'
                : 'Manage admissions, offline-first attendance sync, NCTB GPA tabulation with fourth-subject bonus, cash & bKash fee ledgers, and bilingual parent communication in one multi-tenant workspace.'}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900">
                {lang === 'bn' ? 'নিরাপদ প্রবেশ (অ্যাডমিন, শিক্ষক, অভিভাবক ও শিক্ষার্থী)' : 'Role-Verified Workspace Sign In'}
              </h2>
              <p className="text-xs text-slate-500">
                {lang === 'bn'
                  ? 'গুগল অ্যাকাউন্ট দিয়ে লগইন করুন। প্রতিটি স্কুলের তথ্য আলাদাভাবে সুরক্ষিত।'
                  : 'Sign in with your Google account. Access is verified on the server per school and role.'}
              </p>
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={handleSignIn}
              disabled={loading}
              className="w-full flex items-center justify-center gap-2.5 rounded-lg bg-emerald-800 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <span>{loading ? t.loading : t.signInGoogle}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-200">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <Smartphone className="w-3.5 h-3.5 text-emerald-700" />
                <span>{lang === 'bn' ? 'অফলাইন উপস্থিতি' : 'Offline Attendance'}</span>
              </div>
              <p className="text-xs text-slate-500">
                {lang === 'bn' ? 'ইন্টারনেট ছাড়াই হাজিরা ও অটো-সিঙ্ক' : 'IndexedDB queue auto-syncs on reconnect'}
              </p>
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <BookOpenCheck className="w-3.5 h-3.5 text-emerald-700" />
                <span>{lang === 'bn' ? 'এনসিটিবি জিপিএ' : 'NCTB GPA & 4th Subject'}</span>
              </div>
              <p className="text-xs text-slate-500">
                {lang === 'bn' ? 'স্বয়ংক্রিয় মেধাতালিকা ও মার্কশিট' : 'Configurable board rules & skill reports'}
              </p>
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                <span>{lang === 'bn' ? 'বহু-স্তর নিরাপত্তা' : 'Strict School Isolation'}</span>
              </div>
              <p className="text-xs text-slate-500">
                {lang === 'bn' ? 'শিশু তথ্য সুরক্ষা ও অডিট লগ' : 'RBAC permissions & consent audit trail'}
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 flex">
          <div className="w-full rounded-xl overflow-hidden border border-slate-200 bg-white flex flex-col">
            <div className="relative flex-1 min-h-[280px] bg-emerald-950">
              <img
                src="/src/assets/images/school_campus_banner_1797259665310.jpg"
                alt="Modern educational campus courtyard in Dhaka, Bangladesh"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent flex flex-col justify-end p-6 text-white">
                <p className="text-xs font-medium text-emerald-200">
                  Play Group – Class 5 · Class 6 – Class 10
                </p>
                <p className="mt-1 text-lg font-semibold leading-snug">
                  {lang === 'bn'
                    ? 'প্রশাসক, অধ্যক্ষ, হিসাবরক্ষক, শিক্ষক, অভিভাবক ও শিক্ষার্থীদের জন্য পৃথক ড্যাশবোর্ড।'
                    : 'Dedicated portals for Super Admin, Principal, Office Staff, Accountant, Teachers, Guardians, and High School Students.'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
