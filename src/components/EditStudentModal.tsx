import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Camera, Loader2, Save, Trash2, X } from 'lucide-react';
import { schoolFetch } from '../lib/firebase.ts';
import type { Language } from '../lib/i18n.ts';
import type {
  AcademicSession,
  SchoolClass,
  SchoolSection,
  SchoolShift,
  StudentGuardianInfo,
  StudentRecord,
} from '../types/sms.ts';

interface EditStudentModalProps {
  schoolId: number;
  schoolRole: string;
  studentId: number;
  lang: Language;
  classes: SchoolClass[];
  sections: SchoolSection[];
  sessions: AcademicSession[];
  shifts: SchoolShift[];
  onClose: () => void;
  onSaved: (studentId: number, summaryMessage: string) => Promise<void> | void;
}

type EditTab = 'personal' | 'guardian' | 'academic' | 'additional';

interface EditFormState {
  studentCode: string;
  nameEn: string;
  nameBn: string;
  dob: string;
  gender: string;
  bloodGroup: string;
  photoUrl: string;
  presentAddress: string;
  permanentAddress: string;
  fatherName: string;
  fatherPhone: string;
  fatherOccupation: string;
  motherName: string;
  motherPhone: string;
  motherOccupation: string;
  guardianName: string;
  guardianRelationship: string;
  guardianPhone: string;
  guardianEmail: string;
  emergencyContact: string;
  sessionId: string;
  classId: string;
  sectionId: string;
  rollNumber: string;
  shiftId: string;
  academicGroup: string;
  previousSchool: string;
  admissionDate: string;
  status: string;
  medicalNotes: string;
  specialInstructions: string;
  guardianConsent: boolean;
}

function fileToCompressedDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      reject(new Error('Please select a PNG, JPG, or WebP photograph.'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      reject(new Error('Photograph file must be under 5 MB.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Unable to read image file.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxDim = 480;
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', 0.84);
        resolve(compressed);
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

export const EditStudentModal: React.FC<EditStudentModalProps> = ({
  schoolId,
  schoolRole,
  studentId,
  lang,
  classes,
  sections,
  sessions,
  shifts,
  onClose,
  onSaved,
}) => {
  const [activeTab, setActiveTab] = useState<EditTab>('personal');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const [initialForm, setInitialForm] = useState<EditFormState | null>(null);
  const [form, setForm] = useState<EditFormState | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function fetchProfile() {
      setLoading(true);
      setError('');
      try {
        const res = await schoolFetch(
          schoolId,
          schoolRole,
          `/api/schools/${schoolId}/students/${studentId}`,
        );
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load student details.');
        }
        if (cancelled) return;

        const stu: StudentRecord = data.student;
        const enrList: {
          id: number;
          sessionId?: number;
          classId?: number;
          sectionId?: number | null;
          shiftId?: number | null;
          rollNumber?: number;
          academicGroup?: string;
          status: string;
        }[] = data.enrollments ?? [];
        const activeEnr = enrList.find((e) => e.status === 'active') ?? enrList[0];
        const guardiansList: StudentGuardianInfo[] = data.guardians ?? [];
        const primaryGuardian =
          guardiansList.find((g) => g.isPrimary) ?? guardiansList[0] ?? null;

        const loaded: EditFormState = {
          studentCode: stu.studentCode || '',
          nameEn: stu.nameEn || '',
          nameBn: stu.nameBn || '',
          dob: stu.dob || '',
          gender: stu.gender || 'male',
          bloodGroup: stu.bloodGroup || '',
          photoUrl: stu.photoUrl || '',
          presentAddress: stu.presentAddress || '',
          permanentAddress: stu.permanentAddress || '',
          fatherName: stu.fatherName || '',
          fatherPhone: stu.fatherPhone || '',
          fatherOccupation: stu.fatherOccupation || '',
          motherName: stu.motherName || '',
          motherPhone: stu.motherPhone || '',
          motherOccupation: stu.motherOccupation || '',
          guardianName: primaryGuardian?.nameEn || stu.fatherName || '',
          guardianRelationship: primaryGuardian?.relationship || 'Father',
          guardianPhone: primaryGuardian?.phone || stu.emergencyContact || '',
          guardianEmail: primaryGuardian?.email || '',
          emergencyContact: stu.emergencyContact || primaryGuardian?.phone || '',
          sessionId: activeEnr?.sessionId ? String(activeEnr.sessionId) : sessions[0]?.id ? String(sessions[0].id) : '',
          classId: activeEnr?.classId ? String(activeEnr.classId) : classes[0]?.id ? String(classes[0].id) : '',
          sectionId: activeEnr?.sectionId ? String(activeEnr.sectionId) : '',
          rollNumber: activeEnr?.rollNumber ? String(activeEnr.rollNumber) : '1',
          shiftId: activeEnr?.shiftId ? String(activeEnr.shiftId) : '',
          academicGroup: activeEnr?.academicGroup || 'general',
          previousSchool: stu.previousSchool || '',
          admissionDate: stu.admissionDate || (stu.createdAt ? String(stu.createdAt).slice(0, 10) : ''),
          status: stu.status || 'active',
          medicalNotes: stu.medicalNotes || '',
          specialInstructions: stu.specialInstructions || '',
          guardianConsent: Boolean(stu.guardianConsent),
        };

        setInitialForm(loaded);
        setForm(loaded);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load student information.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchProfile();
    return () => {
      cancelled = true;
    };
  }, [schoolId, schoolRole, studentId, classes, sessions]);

  const isDirty = useMemo(() => {
    if (!initialForm || !form) return false;
    return JSON.stringify(initialForm) !== JSON.stringify(form);
  }, [initialForm, form]);

  const handleRequestClose = () => {
    if (saving) return;
    if (isDirty) {
      setConfirmDiscard(true);
    } else {
      onClose();
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !form) return;
    setError('');
    try {
      const dataUrl = await fileToCompressedDataUrl(file);
      setForm({ ...form, photoUrl: dataUrl });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load photograph.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || saving) return;

    setError('');
    if (!form.nameEn.trim()) {
      setActiveTab('personal');
      setError('Student Name (English) is required.');
      return;
    }
    if (!form.dob) {
      setActiveTab('personal');
      setError('Date of birth is required.');
      return;
    }
    if (!form.classId) {
      setActiveTab('academic');
      setError('Current class is required.');
      return;
    }
    if (form.guardianEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.guardianEmail.trim())) {
      setActiveTab('guardian');
      setError('Please enter a valid guardian email address.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        nameEn: form.nameEn.trim(),
        nameBn: form.nameBn.trim(),
        dob: form.dob,
        gender: form.gender,
        bloodGroup: form.bloodGroup,
        photoUrl: form.photoUrl,
        presentAddress: form.presentAddress.trim(),
        permanentAddress: form.permanentAddress.trim(),
        fatherName: form.fatherName.trim(),
        fatherPhone: form.fatherPhone.trim(),
        fatherOccupation: form.fatherOccupation.trim(),
        motherName: form.motherName.trim(),
        motherPhone: form.motherPhone.trim(),
        motherOccupation: form.motherOccupation.trim(),
        guardianName: form.guardianName.trim(),
        guardianRelationship: form.guardianRelationship.trim(),
        guardianPhone: form.guardianPhone.trim(),
        guardianEmail: form.guardianEmail.trim(),
        emergencyContact: form.emergencyContact.trim(),
        sessionId: form.sessionId ? Number(form.sessionId) : undefined,
        classId: Number(form.classId),
        sectionId: form.sectionId ? Number(form.sectionId) : null,
        rollNumber: Number(form.rollNumber || 1),
        shiftId: form.shiftId ? Number(form.shiftId) : null,
        academicGroup: form.academicGroup || 'general',
        previousSchool: form.previousSchool.trim(),
        admissionDate: form.admissionDate,
        status: form.status,
        medicalNotes: form.medicalNotes.trim(),
        specialInstructions: form.specialInstructions.trim(),
        guardianConsent: form.guardianConsent,
      };

      const res = await schoolFetch(
        schoolId,
        schoolRole,
        `/api/schools/${schoolId}/students/${studentId}`,
        {
          method: 'PUT',
          body: JSON.stringify(payload),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save student changes.');
      }

      const changeSummary =
        data.changesRecorded > 0
          ? `Updated ${data.student.nameEn} (${data.student.studentCode}) — ${data.changesRecorded} field change(s) recorded.`
          : `Saved student record for ${data.student.nameEn} (${data.student.studentCode}).`;

      await onSaved(studentId, changeSummary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save student information.');
    } finally {
      setSaving(false);
    }
  };

  const selectedClass = classes.find((c) => String(c.id) === form?.classId);
  const availableSections = sections.filter((s) => String(s.classId) === form?.classId);

  const tabs: { id: EditTab; label: string; labelBn: string }[] = [
    { id: 'personal', label: 'A. Personal Info', labelBn: 'ক. ব্যক্তিগত তথ্য' },
    { id: 'guardian', label: 'B. Parent & Guardian', labelBn: 'খ. অভিভাবকের তথ্য' },
    { id: 'academic', label: 'C. Academic Info', labelBn: 'গ. একাডেমিক তথ্য' },
    { id: 'additional', label: 'D. Additional & Consent', labelBn: 'ঘ. অতিরিক্ত তথ্য' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-xl bg-white shadow-2xl border border-slate-200 my-6 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <p className="text-xs font-mono tabular-nums text-emerald-800">
              {form?.studentCode || 'Loading...'}
            </p>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              {lang === 'bn' ? 'শিক্ষার্থীর তথ্য সম্পাদনা ও হালনাগাদ' : 'Edit Student Information'}
            </h2>
            <p className="text-xs text-slate-500">
              {lang === 'bn'
                ? 'শিক্ষার্থী, অভিভাবক এবং শ্রেণির তথ্য নির্ভুলভাবে পরিবর্তন করুন।'
                : 'Modify student personal, parent/guardian, academic, and safety records.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleRequestClose}
            aria-label="Close edit modal"
            className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="flex overflow-x-auto border-b border-slate-200 bg-slate-50 px-4 gap-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? 'border-emerald-800 text-emerald-900 bg-white'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {lang === 'bn' ? tab.labelBn : tab.label}
            </button>
          ))}
        </div>

        {/* Unsaved Changes Confirmation Banner */}
        {confirmDiscard && (
          <div className="mx-6 mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-amber-900 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                {lang === 'bn'
                  ? 'আপনার অসংরক্ষিত পরিবর্তন রয়েছে। পরিবর্তন বাতিল করে বন্ধ করতে চান?'
                  : 'You have unsaved changes. Discard changes and close?'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-md bg-amber-800 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                Discard Changes
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="mx-6 mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
            {error}
          </div>
        )}

        {loading || !form ? (
          <div className="p-10 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading student database record...</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
            <div className="p-6 overflow-y-auto space-y-5 flex-1">
              {/* TAB A: PERSONAL INFORMATION */}
              {activeTab === 'personal' && (
                <div className="space-y-4">
                  {/* Photo + Student ID row */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-xl border border-slate-200 bg-slate-50/70">
                    <div className="relative w-20 h-20 rounded-xl border border-slate-300 bg-white overflow-hidden flex items-center justify-center shrink-0">
                      {form.photoUrl ? (
                        <img
                          src={form.photoUrl}
                          alt={form.nameEn}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-lg font-bold text-slate-400">
                          {form.nameEn.slice(0, 2).toUpperCase() || 'ST'}
                        </span>
                      )}
                    </div>

                    <div className="flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
                          <Camera className="w-3.5 h-3.5" />
                          <span>{form.photoUrl ? 'Replace Photograph' : 'Upload Photograph'}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={handlePhotoUpload}
                            className="hidden"
                          />
                        </label>
                        {form.photoUrl && (
                          <button
                            type="button"
                            onClick={() => setForm({ ...form, photoUrl: '' })}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remove
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500">
                        PNG, JPG, or WebP photograph. Automatically resized for fast school network upload.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <label className="block text-xs font-medium text-slate-700">
                      Student ID (Read-only)
                      <input
                        readOnly
                        disabled
                        value={form.studentCode}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm font-mono tabular-nums text-slate-600 cursor-not-allowed"
                      />
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Blood Group
                      <select
                        value={form.bloodGroup}
                        onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        <option value="">Unknown / Not Specified</option>
                        {['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'].map((bg) => (
                          <option key={bg} value={bg}>
                            {bg}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block text-xs font-medium text-slate-700">
                      Student Name (English) *
                      <input
                        required
                        value={form.nameEn}
                        onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      শিক্ষার্থীর নাম (বাংলা)
                      <input
                        value={form.nameBn}
                        onChange={(e) => setForm({ ...form, nameBn: e.target.value })}
                        placeholder="বাংলায় পূর্ণ নাম"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>

                    <label className="block text-xs font-medium text-slate-700">
                      Date of Birth *
                      <input
                        type="date"
                        required
                        value={form.dob}
                        onChange={(e) => setForm({ ...form, dob: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
                      />
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Gender *
                      <select
                        value={form.gender}
                        onChange={(e) => setForm({ ...form, gender: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        <option value="male">Male</option>
                        <option value="female">Female</option>
                        <option value="other">Other</option>
                      </select>
                    </label>
                  </div>

                  <label className="block text-xs font-medium text-slate-700">
                    Present Address
                    <textarea
                      rows={2}
                      value={form.presentAddress}
                      onChange={(e) => setForm({ ...form, presentAddress: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="block text-xs font-medium text-slate-700">
                    Permanent Address
                    <textarea
                      rows={2}
                      value={form.permanentAddress}
                      onChange={(e) => setForm({ ...form, permanentAddress: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>
                </div>
              )}

              {/* TAB B: PARENT AND GUARDIAN INFORMATION */}
              {activeTab === 'guardian' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="block text-xs font-medium text-slate-700">
                      Father&apos;s Name
                      <input
                        value={form.fatherName}
                        onChange={(e) => setForm({ ...form, fatherName: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Father&apos;s Phone Number
                      <input
                        value={form.fatherPhone}
                        onChange={(e) => setForm({ ...form, fatherPhone: e.target.value })}
                        placeholder="017XXXXXXXX"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                      />
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Father&apos;s Occupation
                      <input
                        value={form.fatherOccupation}
                        onChange={(e) => setForm({ ...form, fatherOccupation: e.target.value })}
                        placeholder="e.g., Service, Business"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>

                    <label className="block text-xs font-medium text-slate-700">
                      Mother&apos;s Name
                      <input
                        value={form.motherName}
                        onChange={(e) => setForm({ ...form, motherName: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Mother&apos;s Phone Number
                      <input
                        value={form.motherPhone}
                        onChange={(e) => setForm({ ...form, motherPhone: e.target.value })}
                        placeholder="018XXXXXXXX"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                      />
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Mother&apos;s Occupation
                      <input
                        value={form.motherOccupation}
                        onChange={(e) => setForm({ ...form, motherOccupation: e.target.value })}
                        placeholder="e.g., Homemaker, Teacher"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>
                  </div>

                  <div className="border-t border-slate-200 pt-4">
                    <h3 className="text-xs font-semibold text-slate-900 mb-3">
                      Primary Legal Guardian & Emergency Contact
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <label className="block text-xs font-medium text-slate-700">
                        Guardian Name
                        <input
                          value={form.guardianName}
                          onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </label>
                      <label className="block text-xs font-medium text-slate-700">
                        Guardian Relationship
                        <select
                          value={form.guardianRelationship}
                          onChange={(e) =>
                            setForm({ ...form, guardianRelationship: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        >
                          {[
                            'Father',
                            'Mother',
                            'Grandfather',
                            'Grandmother',
                            'Uncle',
                            'Aunt',
                            'Brother',
                            'Sister',
                            'Legal Guardian',
                            'Other',
                          ].map((rel) => (
                            <option key={rel} value={rel}>
                              {rel}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-xs font-medium text-slate-700">
                        Guardian Phone Number
                        <input
                          value={form.guardianPhone}
                          onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })}
                          placeholder="017XXXXXXXX"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                        />
                      </label>
                      <label className="block text-xs font-medium text-slate-700">
                        Guardian Email (Parent Portal Login)
                        <input
                          type="email"
                          value={form.guardianEmail}
                          onChange={(e) => setForm({ ...form, guardianEmail: e.target.value })}
                          placeholder="guardian@gmail.com"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </label>
                      <label className="block text-xs font-medium text-slate-700 sm:col-span-2">
                        Emergency Contact Number
                        <input
                          value={form.emergencyContact}
                          onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })}
                          placeholder="017XXXXXXXX"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB C: ACADEMIC INFORMATION */}
              {activeTab === 'academic' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Academic Session *
                    <select
                      value={form.sessionId}
                      onChange={(e) => setForm({ ...form, sessionId: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      {sessions.map((ses) => (
                        <option key={ses.id} value={ses.id}>
                          {ses.name} {ses.isCurrent ? '(Current)' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs font-medium text-slate-700">
                    Current Class *
                    <select
                      value={form.classId}
                      onChange={(e) =>
                        setForm({ ...form, classId: e.target.value, sectionId: '' })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      {classes.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          {cls.name} {cls.nameBn ? `(${cls.nameBn})` : ''}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-xs font-medium text-slate-700">
                    Section
                    <select
                      value={form.sectionId}
                      onChange={(e) => setForm({ ...form, sectionId: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="">Unassigned / Default</option>
                      {availableSections.map((sec) => (
                        <option key={sec.id} value={sec.id}>
                          Section {sec.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs font-medium text-slate-700">
                    Roll Number
                    <input
                      type="number"
                      min={1}
                      max={9999}
                      value={form.rollNumber}
                      onChange={(e) => setForm({ ...form, rollNumber: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
                    />
                  </label>

                  <label className="block text-xs font-medium text-slate-700">
                    Shift
                    <select
                      value={form.shiftId}
                      onChange={(e) => setForm({ ...form, shiftId: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="">Default Shift</option>
                      {shifts.map((sh) => (
                        <option key={sh.id} value={sh.id}>
                          {sh.name} ({sh.startTime} – {sh.endTime})
                        </option>
                      ))}
                    </select>
                  </label>

                  {(selectedClass?.hasGroups || form.academicGroup !== 'general') && (
                    <label className="block text-xs font-medium text-slate-700">
                      Academic Group (Classes 9–10)
                      <select
                        value={form.academicGroup}
                        onChange={(e) => setForm({ ...form, academicGroup: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        <option value="general">General</option>
                        <option value="science">Science</option>
                        <option value="business_studies">Business Studies</option>
                        <option value="humanities">Humanities</option>
                      </select>
                    </label>
                  )}

                  <label className="block text-xs font-medium text-slate-700">
                    Previous School
                    <input
                      value={form.previousSchool}
                      onChange={(e) => setForm({ ...form, previousSchool: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>

                  <label className="block text-xs font-medium text-slate-700">
                    Admission Date
                    <input
                      type="date"
                      value={form.admissionDate}
                      onChange={(e) => setForm({ ...form, admissionDate: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
                    />
                  </label>

                  <label className="block text-xs font-medium text-slate-700">
                    Student Status
                    <select
                      value={form.status}
                      onChange={(e) => setForm({ ...form, status: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="active">Active</option>
                      <option value="pending">Pending Principal Approval</option>
                      <option value="archived">Archived</option>
                      <option value="transferred">Transferred</option>
                    </select>
                  </label>
                </div>
              )}

              {/* TAB D: ADDITIONAL INFORMATION */}
              {activeTab === 'additional' && (
                <div className="space-y-4">
                  <label className="block text-xs font-medium text-slate-700">
                    Medical or Emergency Notes
                    <textarea
                      rows={3}
                      value={form.medicalNotes}
                      onChange={(e) => setForm({ ...form, medicalNotes: e.target.value })}
                      placeholder="Allergies, asthma, medication, or emergency care notes..."
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>

                  <label className="block text-xs font-medium text-slate-700">
                    Special Instructions
                    <textarea
                      rows={3}
                      value={form.specialInstructions}
                      onChange={(e) => setForm({ ...form, specialInstructions: e.target.value })}
                      placeholder="Pickup authorization notes, transport schedule, or learning support..."
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>

                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                    <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.guardianConsent}
                        onChange={(e) =>
                          setForm({ ...form, guardianConsent: e.target.checked })
                        }
                        className="mt-0.5"
                      />
                      <span>
                        <strong className="block text-slate-900">Guardian Consent Status</strong>
                        Guardian consent is verified for maintaining identity, academic, attendance,
                        and emergency contact records under Bangladesh child data protection guidelines.
                      </span>
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4 rounded-b-xl">
              <div className="text-xs text-slate-500">
                {isDirty ? (
                  <span className="font-medium text-amber-800">Unsaved changes ready to save</span>
                ) : (
                  <span>All fields match saved database record</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleRequestClose}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 cursor-pointer disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>{saving ? 'Saving Changes...' : 'Save Changes'}</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
