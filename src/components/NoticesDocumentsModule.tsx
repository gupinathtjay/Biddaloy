import React, { useCallback, useEffect, useState } from 'react';
import { Bell, FileText, Megaphone, Printer } from 'lucide-react';
import { schoolFetch } from '../lib/firebase.ts';
import { formatBdt, formatDhakaDate, type Language, TRANSLATIONS } from '../lib/i18n.ts';
import type { StaffRecord, StudentRecord } from '../types/sms.ts';

interface NoticesDocumentsModuleProps {
  schoolId: number;
  schoolRole: string;
  lang: Language;
  mode: 'notices' | 'documents';
}

export const NoticesDocumentsModule: React.FC<NoticesDocumentsModuleProps> = ({
  schoolId,
  schoolRole,
  lang,
  mode,
}) => {
  const [notices, setNotices] = useState<
    {
      id: number;
      title: string;
      titleBn: string;
      body: string;
      bodyBn: string;
      category: string;
      targetRole: string;
      isEmergency: boolean;
      createdAt: string;
    }[]
  >([]);
  const [smsEstimate, setSmsEstimate] = useState<{
    language: string;
    segmentsPerRecipient: number;
    recipientCount: number;
    estimatedCostBdt: number;
    smsProviderConfigured: boolean;
  } | null>(null);

  const [noticeForm, setNoticeForm] = useState({
    title: '',
    titleBn: '',
    body: '',
    bodyBn: '',
    category: 'general',
    targetRole: 'all',
    isEmergency: false,
    sendSmsConfirmed: false,
  });

  // Documents state
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [staff, setStaff] = useState<StaffRecord[]>([]);
  const [issuedDocs, setIssuedDocs] = useState<
    { id: number; docType: string; serialNumber: string; issuedAt: string; payloadJson: Record<string, string> }[]
  >([]);
  const [docType, setDocType] = useState('student_id');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [previewDoc, setPreviewDoc] = useState<{
    docType: string;
    serialNumber: string;
    subjectName: string;
    code: string;
    extra: string;
  } | null>(null);

  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const t = TRANSLATIONS[lang];
  const canPublish =
    schoolRole === 'principal' || schoolRole === 'office_admin' || schoolRole === 'super_admin_support';

  const loadData = useCallback(async () => {
    try {
      const [nRes, dRes, sRes] = await Promise.all([
        schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/notices`),
        schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/documents`),
        schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/students`),
      ]);
      const nData = await nRes.json();
      const dData = await dRes.json();
      const sData = await sRes.json();
      setNotices(nData.notices ?? []);
      setIssuedDocs(dData.documents ?? []);
      setStudents(sData.students ?? []);
      if (sData.students?.length && !selectedStudentId) {
        setSelectedStudentId(String(sData.students[0].id));
      }

      if (canPublish) {
        const stfRes = await schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/staff`);
        if (stfRes.ok) {
          const stfData = await stfRes.json();
          setStaff(stfData.staff ?? []);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load communications.');
    }
  }, [schoolId, schoolRole, canPublish]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleEstimateSms = async () => {
    const msg = noticeForm.bodyBn || noticeForm.body;
    const res = await schoolFetch(
      schoolId,
      schoolRole,
      `/api/schools/${schoolId}/notices/sms-estimate`,
      {
        method: 'POST',
        body: JSON.stringify({ message: msg, targetRole: noticeForm.targetRole }),
      },
    );
    if (res.ok) {
      setSmsEstimate(await res.json());
    }
  };

  const handlePublishNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      const res = await schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/notices`, {
        method: 'POST',
        body: JSON.stringify(noticeForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to publish notice.');
      setNoticeForm({
        title: '',
        titleBn: '',
        body: '',
        bodyBn: '',
        category: 'general',
        targetRole: 'all',
        isEmergency: false,
        sendSmsConfirmed: false,
      });
      setSmsEstimate(null);
      setFeedback(data.message);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Notice failed.');
    }
  };

  const handleIssueDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const stu = students.find((s) => String(s.id) === selectedStudentId);
    const stf = staff.find((s) => String(s.id) === selectedStaffId);
    const isTeacherDoc = docType === 'teacher_id';

    const payload = isTeacherDoc
      ? {
          subjectName: stf?.nameEn || 'Staff Member',
          code: stf?.staffCode || 'STF-001',
          extra: stf?.designation || 'Teacher',
        }
      : {
          subjectName: stu?.nameEn || 'Student',
          code: stu?.studentCode || 'STU-001',
          extra: `${stu?.enrollment?.className || ''} · Roll #${stu?.enrollment?.rollNumber || '1'}`,
        };

    try {
      const res = await schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/documents`, {
        method: 'POST',
        body: JSON.stringify({
          docType,
          studentId: !isTeacherDoc && selectedStudentId ? Number(selectedStudentId) : null,
          staffId: isTeacherDoc && selectedStaffId ? Number(selectedStaffId) : null,
          payload,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to issue document.');
      setPreviewDoc({
        docType,
        serialNumber: data.document.serialNumber,
        ...payload,
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document generation failed.');
    }
  };

  if (mode === 'notices') {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.notices}</h1>
          <p className="text-xs text-slate-500">
            Bilingual Bangla & English announcements with pre-send SMS segment & ৳ cost preview.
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

        {canPublish && (
          <form
            onSubmit={handlePublishNotice}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Compose Notice</h2>
              <button
                type="button"
                onClick={() =>
                  setNoticeForm({
                    ...noticeForm,
                    title: 'Half-Yearly Exam Schedule Notice',
                    titleBn: 'অর্ধবার্ষিক পরীক্ষার সময়সূচি বিজ্ঞপ্তি',
                    body: 'Examinations begin at 10:00 AM. Collect admit cards from the office.',
                    bodyBn: 'আগামী সপ্তাহ থেকে সকাল ১০টায় পরীক্ষা শুরু হবে। অফিস থেকে প্রবেশপত্র সংগ্রহ করুন।',
                    category: 'exam',
                  })
                }
                className="text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
              >
                Load Bangla/English Template
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                value={noticeForm.title}
                onChange={(e) => setNoticeForm({ ...noticeForm, title: e.target.value })}
                placeholder="Notice Title (English) *"
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                value={noticeForm.titleBn}
                onChange={(e) => setNoticeForm({ ...noticeForm, titleBn: e.target.value })}
                placeholder="নোটিশ শিরোনাম (বাংলা)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <textarea
                required
                rows={2}
                value={noticeForm.body}
                onChange={(e) => setNoticeForm({ ...noticeForm, body: e.target.value })}
                placeholder="Notice details (English) *"
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <textarea
                rows={2}
                value={noticeForm.bodyBn}
                onChange={(e) => setNoticeForm({ ...noticeForm, bodyBn: e.target.value })}
                placeholder="বিস্তারিত বিবরণ (বাংলা)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={noticeForm.category}
                  onChange={(e) => setNoticeForm({ ...noticeForm, category: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                >
                  <option value="general">General Announcement</option>
                  <option value="exam">Examination Notice</option>
                  <option value="holiday">Holiday Announcement</option>
                  <option value="fee">Fee Reminder</option>
                  <option value="emergency">Emergency Alert</option>
                </select>
                <select
                  value={noticeForm.targetRole}
                  onChange={(e) => setNoticeForm({ ...noticeForm, targetRole: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                >
                  <option value="all">All School Members</option>
                  <option value="guardian">Guardians Only</option>
                  <option value="teacher">Teachers Only</option>
                  <option value="student">High School Students</option>
                </select>
                <button
                  type="button"
                  onClick={handleEstimateSms}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Estimate Bulk SMS Cost
                </button>
              </div>

              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Megaphone className="w-3.5 h-3.5" />
                Publish Notice
              </button>
            </div>

            {smsEstimate && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-2">
                <div className="flex flex-wrap gap-4 font-mono tabular-nums text-slate-800">
                  <span>Recipients: {smsEstimate.recipientCount}</span>
                  <span>Encoding: {smsEstimate.language}</span>
                  <span>Segments/SMS: {smsEstimate.segmentsPerRecipient}</span>
                  <span>Est. Cost: {formatBdt(smsEstimate.estimatedCostBdt, lang)}</span>
                </div>
                {smsEstimate.smsProviderConfigured ? (
                  <label className="flex items-center gap-2 text-emerald-900 font-medium">
                    <input
                      type="checkbox"
                      checked={noticeForm.sendSmsConfirmed}
                      onChange={(e) =>
                        setNoticeForm({ ...noticeForm, sendSmsConfirmed: e.target.checked })
                      }
                    />
                    Confirm sending bulk SMS using configured provider
                  </label>
                ) : (
                  <p className="text-amber-800">
                    SMS provider is not active in School Settings. Notice will be published to
                    in-app portals without sending external SMS.
                  </p>
                )}
              </div>
            )}
          </form>
        )}

        <div className="space-y-3">
          {notices.map((n) => (
            <div key={n.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="capitalize">
                  {n.category} · Audience: {n.targetRole}
                </span>
                <span className="font-mono">{formatDhakaDate(n.createdAt, lang)}</span>
              </div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Bell className="w-4 h-4 text-emerald-800 shrink-0" />
                <span>{lang === 'bn' && n.titleBn ? n.titleBn : n.title}</span>
              </h3>
              <p className="text-xs text-slate-700 leading-relaxed">
                {lang === 'bn' && n.bodyBn ? n.bodyBn : n.body}
              </p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="no-print">
        <h1 className="text-xl font-bold text-slate-900">{t.documents}</h1>
        <p className="text-xs text-slate-500">
          Generate printable ID cards, admit cards, seat plans, testimonials, and transfer
          certificates.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800 no-print">
          {error}
        </div>
      )}

      {canPublish && (
        <form
          onSubmit={handleIssueDocument}
          className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-end gap-3 no-print"
        >
          <label className="text-xs font-medium text-slate-700">
            Document Type
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="mt-1 block rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            >
              <option value="student_id">Student ID Card</option>
              <option value="teacher_id">Teacher / Staff ID Card</option>
              <option value="admit_card">Examination Admit Card</option>
              <option value="seat_plan">Examination Seat Plan</option>
              <option value="testimonial">Character Testimonial</option>
              <option value="transfer_certificate">Transfer Certificate (TC)</option>
            </select>
          </label>

          {docType === 'teacher_id' ? (
            <label className="text-xs font-medium text-slate-700">
              Staff / Teacher
              <select
                value={selectedStaffId}
                onChange={(e) => setSelectedStaffId(e.target.value)}
                className="mt-1 block rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              >
                <option value="">Select staff...</option>
                {staff.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.nameEn} ({st.staffCode})
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="text-xs font-medium text-slate-700">
              Student
              <select
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="mt-1 block rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              >
                {students.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.nameEn} ({st.studentCode})
                  </option>
                ))}
              </select>
            </label>
          )}

          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            Issue & Preview Document
          </button>
        </form>
      )}

      {previewDoc && (
        <div className="bg-white border-2 border-emerald-900/20 rounded-xl p-8 max-w-xl space-y-5 print-sheet">
          <div className="flex items-start justify-between border-b border-slate-200 pb-4">
            <div className="flex items-center gap-3">
              <img
                src="/src/assets/images/school_crest_emblem_1797259666141.jpg"
                alt="Institutional Seal"
                referrerPolicy="no-referrer"
                className="w-12 h-12 object-contain"
              />
              <div>
                <h2 className="text-base font-bold text-slate-900 uppercase">
                  {previewDoc.docType.replace('_', ' ')}
                </h2>
                <p className="text-xs font-mono text-slate-500">
                  Serial: {previewDoc.serialNumber}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print inline-flex items-center gap-1 rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              {t.print}
            </button>
          </div>

          <div className="space-y-2 text-sm text-slate-800">
            <p>
              <strong>Holder Name:</strong> {previewDoc.subjectName}
            </p>
            <p>
              <strong>ID / Code:</strong>{' '}
              <span className="font-mono">{previewDoc.code}</span>
            </p>
            <p>
              <strong>Academic Details:</strong> {previewDoc.extra}
            </p>
            <p className="text-xs text-slate-600 pt-2">
              This official institutional document is verified in the school registry for Session
              2026 (Asia/Dhaka).
            </p>
          </div>

          <div className="flex justify-between pt-8 text-xs text-slate-500">
            <span className="border-t border-slate-300 pt-1 px-3">Office Seal</span>
            <span className="border-t border-slate-300 pt-1 px-3">Principal Signature</span>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
          Issued Document Registry ({issuedDocs.length})
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          {issuedDocs.map((d) => (
            <div key={d.id} className="px-4 py-3 flex items-center justify-between">
              <div>
                <span className="font-mono font-semibold text-slate-900">{d.serialNumber}</span>
                <span className="text-slate-500 ml-2 capitalize">
                  {d.docType.replace('_', ' ')} · {d.payloadJson?.subjectName || ''}
                </span>
              </div>
              <span className="font-mono text-slate-500">{formatDhakaDate(d.issuedAt, lang)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
