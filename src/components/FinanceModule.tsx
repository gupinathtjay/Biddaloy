import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, CreditCard, Plus, Printer, Receipt, XCircle } from 'lucide-react';
import { schoolFetch } from '../lib/firebase.ts';
import { formatBdt, formatDhakaDate, getDhakaTodayIso, type Language, TRANSLATIONS } from '../lib/i18n.ts';
import type { SchoolClass, StudentRecord } from '../types/sms.ts';

interface FinanceModuleProps {
  schoolId: number;
  schoolRole: string;
  lang: Language;
}

interface InvoiceRow {
  id: number;
  invoiceNumber: string;
  studentId: number;
  studentName: string;
  studentCode: string;
  monthLabel: string;
  dueDate: string;
  subtotal: number;
  discountAmount: number;
  waiverAmount: number;
  lateFine: number;
  totalAmount: number;
  paidAmount: number;
  status: string;
}

interface PaymentRow {
  id: number;
  invoiceId: number;
  studentId: number;
  studentName: string;
  studentCode: string;
  receiptNumber: string;
  amount: number;
  method: string;
  transactionRef: string;
  verificationStatus: string;
  paidAt: string;
}

interface ExpenseRow {
  id: number;
  title: string;
  category: string;
  amount: number;
  expenseDate: string;
}

export const FinanceModule: React.FC<FinanceModuleProps> = ({
  schoolId,
  schoolRole,
  lang,
}) => {
  const [tab, setTab] = useState<'invoices' | 'payments' | 'expenses'>('invoices');
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [feeTypes, setFeeTypes] = useState<{ id: number; name: string; defaultAmount: number }[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [summary, setSummary] = useState({
    verifiedCollected: 0,
    pendingVerification: 0,
    totalOutstanding: 0,
    totalExpenses: 0,
    netBalance: 0,
  });

  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [payingInvoice, setPayingInvoice] = useState<InvoiceRow | null>(null);
  const [printableReceipt, setPrintableReceipt] = useState<PaymentRow | null>(null);
  const [showExpenseModal, setShowExpenseModal] = useState(false);

  const [invForm, setInvForm] = useState({
    mode: 'class',
    classId: '',
    studentId: '',
    monthLabel: 'December 2026',
    dueDate: '2026-12-28',
    feeTypeId: '',
    description: 'Monthly Tuition Fee',
    amount: '1800',
    discountAmount: '0',
  });

  const [payForm, setPayForm] = useState({
    amount: '',
    method: 'cash',
    transactionRef: '',
    notes: '',
  });

  const [expForm, setExpForm] = useState({
    title: '',
    category: 'utilities',
    amount: '',
    expenseDate: getDhakaTodayIso(),
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const t = TRANSLATIONS[lang];

  const isAccountingStaff =
    schoolRole === 'principal' ||
    schoolRole === 'accountant' ||
    schoolRole === 'office_admin' ||
    schoolRole === 'super_admin_support';
  const canVerifyOrExpense =
    schoolRole === 'principal' || schoolRole === 'accountant' || schoolRole === 'super_admin_support';

  const loadFinance = useCallback(async () => {
    setLoading(true);
    try {
      const [finRes, acadRes, stuRes] = await Promise.all([
        schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/finance/overview`),
        schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/academic/overview`),
        schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/students?status=active`),
      ]);
      const finData = await finRes.json();
      const acadData = await acadRes.json();
      const stuData = await stuRes.json();
      if (!finRes.ok) throw new Error(finData.error || 'Failed to load finance.');

      setInvoices(finData.invoices ?? []);
      setPayments(finData.payments ?? []);
      setExpenses(finData.expenses ?? []);
      setFeeTypes(finData.feeTypes ?? []);
      setSummary(finData.summary);
      setClasses(acadData.classes ?? []);
      setStudents(stuData.students ?? []);
      if (acadData.classes?.length && !invForm.classId) {
        setInvForm((p) => ({ ...p, classId: String(acadData.classes[0].id) }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load financial records.');
    } finally {
      setLoading(false);
    }
  }, [schoolId, schoolRole]);

  useEffect(() => {
    loadFinance();
  }, [loadFinance]);

  const handleGenerateInvoices = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      const res = await schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/invoices`, {
        method: 'POST',
        body: JSON.stringify({
          classId: invForm.mode === 'class' ? Number(invForm.classId) : undefined,
          studentId: invForm.mode === 'student' ? Number(invForm.studentId) : undefined,
          monthLabel: invForm.monthLabel,
          dueDate: invForm.dueDate,
          discountAmount: Number(invForm.discountAmount || 0),
          items: [
            {
              feeTypeId: invForm.feeTypeId ? Number(invForm.feeTypeId) : undefined,
              description: invForm.description,
              amount: Number(invForm.amount),
            },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invoice generation failed.');
      setShowInvoiceModal(false);
      setFeedback(`Generated ${data.count} invoice(s) successfully.`);
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate invoices.');
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingInvoice) return;
    setError('');
    setFeedback('');
    try {
      const res = await schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          invoiceId: payingInvoice.id,
          amount: Number(payForm.amount),
          method: payForm.method,
          transactionRef: payForm.transactionRef,
          notes: payForm.notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Payment recording failed.');
      setPayingInvoice(null);
      setPayForm({ amount: '', method: 'cash', transactionRef: '', notes: '' });
      setFeedback(data.message);
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment error.');
    }
  };

  const handleVerifyPayment = async (paymentId: number, status: 'verified' | 'rejected') => {
    try {
      const res = await schoolFetch(
        schoolId,
        schoolRole,
        `/api/schools/${schoolId}/payments/${paymentId}/verify`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Verification failed.');
      setFeedback(`Payment marked as ${status}.`);
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification error.');
    }
  };

  const handleRecordExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await schoolFetch(schoolId, schoolRole, `/api/schools/${schoolId}/expenses`, {
        method: 'POST',
        body: JSON.stringify({
          ...expForm,
          amount: Number(expForm.amount),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to record expense.');
      setShowExpenseModal(false);
      setExpForm({ title: '', category: 'utilities', amount: '', expenseDate: getDhakaTodayIso() });
      setFeedback('School expense recorded.');
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Expense recording failed.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.fees}</h1>
          <p className="text-xs text-slate-500">
            {lang === 'bn'
              ? 'মাসিক বেতন ইনভয়েস, নগদ ও বিকাশ ট্রানজেকশন যাচাই এবং স্কুল ব্যয় হিসাব'
              : 'Invoices, partial payments, manual bKash TrxID verification, printable ৳ receipts, and expense ledger.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAccountingStaff && (
            <button
              type="button"
              onClick={() => setShowInvoiceModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Generate Invoices
            </button>
          )}
          {canVerifyOrExpense && (
            <button
              type="button"
              onClick={() => setShowExpenseModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Expense
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800 no-print">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900 no-print">
          {feedback}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 no-print">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Verified Collection</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-800">
            {formatBdt(summary.verifiedCollected, lang)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Pending bKash Verification</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-amber-700">
            {formatBdt(summary.pendingVerification, lang)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{t.outstandingFees}</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-red-700">
            {formatBdt(summary.totalOutstanding, lang)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Net Cash Position</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatBdt(summary.netBalance, lang)}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit no-print">
        <button
          type="button"
          onClick={() => setTab('invoices')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
            tab === 'invoices' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          Invoices ({invoices.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('payments')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
            tab === 'payments' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          Payments & Receipts ({payments.length})
        </button>
        {schoolRole !== 'guardian' && schoolRole !== 'student' && (
          <button
            type="button"
            onClick={() => setTab('expenses')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              tab === 'expenses' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Expenses ({expenses.length})
          </button>
        )}
      </div>

      {/* Printable Receipt View */}
      {printableReceipt && (
        <div className="bg-white border border-slate-300 rounded-xl p-6 max-w-xl space-y-4 print-sheet">
          <div className="flex items-start justify-between border-b border-slate-200 pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Official Fee Payment Receipt</h2>
              <p className="text-xs font-mono text-slate-500">
                Receipt #{printableReceipt.receiptNumber} ·{' '}
                {formatDhakaDate(printableReceipt.paidAt, lang)}
              </p>
            </div>
            <div className="flex gap-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                {t.print}
              </button>
              <button
                type="button"
                onClick={() => setPrintableReceipt(null)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-slate-500 block">Student</span>
              <strong>{printableReceipt.studentName}</strong> ({printableReceipt.studentCode})
            </div>
            <div>
              <span className="text-slate-500 block">Payment Method</span>
              <strong className="uppercase">{printableReceipt.method.replace('_', ' ')}</strong>
              {printableReceipt.transactionRef && ` · TrxID: ${printableReceipt.transactionRef}`}
            </div>
            <div>
              <span className="text-slate-500 block">Amount Paid</span>
              <strong className="text-base font-mono text-emerald-800">
                {formatBdt(printableReceipt.amount, lang)}
              </strong>
            </div>
            <div>
              <span className="text-slate-500 block">Verification Status</span>
              <strong className="capitalize">{printableReceipt.verificationStatus}</strong>
            </div>
          </div>
        </div>
      )}

      {!printableReceipt && tab === 'invoices' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-8 text-xs text-slate-500">{t.loading}</div>
          ) : invoices.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">{t.noRecords}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Invoice #</th>
                    <th className="px-4 py-3 font-semibold">Student</th>
                    <th className="px-4 py-3 font-semibold">Period / Due</th>
                    <th className="px-4 py-3 font-semibold text-right">Total</th>
                    <th className="px-4 py-3 font-semibold text-right">Paid</th>
                    <th className="px-4 py-3 font-semibold text-right">Balance</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invoices.map((inv) => {
                    const due = Math.max(0, inv.totalAmount - inv.paidAmount);
                    return (
                      <tr key={inv.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono text-slate-700">{inv.invoiceNumber}</td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{inv.studentName}</div>
                          <div className="text-slate-500 font-mono">{inv.studentCode}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {inv.monthLabel} · Due {inv.dueDate}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatBdt(inv.totalAmount, lang)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-800">
                          {formatBdt(inv.paidAmount, lang)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                          {formatBdt(due, lang)}
                        </td>
                        <td className="px-4 py-3 capitalize font-medium">{inv.status}</td>
                        <td className="px-4 py-3 text-right">
                          {due > 0 && (isAccountingStaff || schoolRole === 'guardian') && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayingInvoice(inv);
                                setPayForm({
                                  amount: String(due),
                                  method: schoolRole === 'guardian' ? 'bkash_manual' : 'cash',
                                  transactionRef: '',
                                  notes: '',
                                });
                              }}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-800 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-900 cursor-pointer"
                            >
                              <CreditCard className="w-3 h-3" />
                              Record Payment
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {!printableReceipt && tab === 'payments' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Receipt #</th>
                  <th className="px-4 py-3 font-semibold">Student</th>
                  <th className="px-4 py-3 font-semibold">Method & TrxID</th>
                  <th className="px-4 py-3 font-semibold text-right">Amount</th>
                  <th className="px-4 py-3 font-semibold">Verification</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono">{p.receiptNumber}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{p.studentName}</div>
                      <div className="text-slate-500 font-mono">{p.studentCode}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="uppercase font-medium">{p.method.replace('_', ' ')}</span>
                      {p.transactionRef && (
                        <div className="font-mono text-slate-500">Ref: {p.transactionRef}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                      {formatBdt(p.amount, lang)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-medium capitalize ${
                          p.verificationStatus === 'verified'
                            ? 'text-emerald-700'
                            : p.verificationStatus === 'pending'
                              ? 'text-amber-700'
                              : 'text-red-700'
                        }`}
                      >
                        {p.verificationStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      {p.verificationStatus === 'verified' && (
                        <button
                          type="button"
                          onClick={() => setPrintableReceipt(p)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 cursor-pointer"
                        >
                          <Receipt className="w-3 h-3" />
                          Receipt
                        </button>
                      )}
                      {canVerifyOrExpense && p.verificationStatus === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleVerifyPayment(p.id, 'verified')}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-800 px-2.5 py-1 text-xs font-medium text-white cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            Verify
                          </button>
                          <button
                            type="button"
                            onClick={() => handleVerifyPayment(p.id, 'rejected')}
                            className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2 py-1 text-xs text-red-700 cursor-pointer"
                          >
                            <XCircle className="w-3 h-3" />
                            Reject
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!printableReceipt && tab === 'expenses' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Description</th>
                <th className="px-4 py-3 font-semibold">Category</th>
                <th className="px-4 py-3 font-semibold text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {expenses.map((ex) => (
                <tr key={ex.id}>
                  <td className="px-4 py-3 font-mono">{ex.expenseDate}</td>
                  <td className="px-4 py-3 font-medium text-slate-900">{ex.title}</td>
                  <td className="px-4 py-3 capitalize text-slate-600">{ex.category}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                    {formatBdt(ex.amount, lang)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal: Generate Invoices */}
      {showInvoiceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleGenerateInvoices}
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl border border-slate-200 space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900">Generate Fee Invoices</h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setInvForm({ ...invForm, mode: 'class' })}
                className={`flex-1 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                  invForm.mode === 'class' ? 'border-emerald-800 bg-emerald-50 text-emerald-900' : 'border-slate-200'
                }`}
              >
                Class-wise Bulk
              </button>
              <button
                type="button"
                onClick={() => setInvForm({ ...invForm, mode: 'student' })}
                className={`flex-1 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                  invForm.mode === 'student' ? 'border-emerald-800 bg-emerald-50 text-emerald-900' : 'border-slate-200'
                }`}
              >
                Individual Student
              </button>
            </div>
            {invForm.mode === 'class' ? (
              <label className="block text-xs font-medium text-slate-700">
                Target Class *
                <select
                  required
                  value={invForm.classId}
                  onChange={(e) => setInvForm({ ...invForm, classId: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="block text-xs font-medium text-slate-700">
                Target Student *
                <select
                  required
                  value={invForm.studentId}
                  onChange={(e) => setInvForm({ ...invForm, studentId: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="">Select student...</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nameEn} ({s.studentCode})
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="block text-xs font-medium text-slate-700">
              Fee Category
              <select
                value={invForm.feeTypeId}
                onChange={(e) => {
                  const ft = feeTypes.find((f) => String(f.id) === e.target.value);
                  setInvForm({
                    ...invForm,
                    feeTypeId: e.target.value,
                    description: ft ? ft.name : invForm.description,
                    amount: ft ? String(ft.defaultAmount) : invForm.amount,
                  });
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">Custom Fee Item</option>
                {feeTypes.map((ft) => (
                  <option key={ft.id} value={ft.id}>
                    {ft.name} ({formatBdt(ft.defaultAmount, lang)})
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-slate-700">
                Month / Term Label
                <input
                  required
                  value={invForm.monthLabel}
                  onChange={(e) => setInvForm({ ...invForm, monthLabel: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Due Date
                <input
                  type="date"
                  required
                  value={invForm.dueDate}
                  onChange={(e) => setInvForm({ ...invForm, dueDate: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Amount (৳) *
                <input
                  type="number"
                  required
                  min={0}
                  value={invForm.amount}
                  onChange={(e) => setInvForm({ ...invForm, amount: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Scholarship / Discount (৳)
                <input
                  type="number"
                  min={0}
                  value={invForm.discountAmount}
                  onChange={(e) => setInvForm({ ...invForm, discountAmount: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowInvoiceModal(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Generate
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Record Cash / Manual bKash Payment */}
      {payingInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleRecordPayment}
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl border border-slate-200 space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900">
              Record Payment · {payingInvoice.invoiceNumber}
            </h2>
            <p className="text-xs text-slate-600">
              Student: {payingInvoice.studentName} · Remaining Due:{' '}
              <strong className="font-mono">
                {formatBdt(payingInvoice.totalAmount - payingInvoice.paidAmount, lang)}
              </strong>
            </p>
            <label className="block text-xs font-medium text-slate-700">
              Amount (৳) *
              <input
                type="number"
                required
                min={1}
                value={payForm.amount}
                onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Payment Method
              <select
                value={payForm.method}
                onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {schoolRole !== 'guardian' && <option value="cash">Cash (Office Counter)</option>}
                <option value="bkash_manual">Manual bKash (Requires TrxID Verification)</option>
                <option value="nagad_manual">Manual Nagad (Requires TrxID Verification)</option>
                <option value="bank">Bank Deposit</option>
              </select>
            </label>
            {(payForm.method === 'bkash_manual' || payForm.method === 'nagad_manual' || payForm.method === 'bank') && (
              <label className="block text-xs font-medium text-slate-700">
                Transaction Reference (TrxID) *
                <input
                  required
                  value={payForm.transactionRef}
                  onChange={(e) => setPayForm({ ...payForm, transactionRef: e.target.value })}
                  placeholder="e.g., BK9X821M44"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase"
                />
              </label>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayingInvoice(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Submit Payment
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Record Expense */}
      {showExpenseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleRecordExpense}
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl border border-slate-200 space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900">Record School Expense</h2>
            <label className="block text-xs font-medium text-slate-700">
              Expense Title *
              <input
                required
                value={expForm.title}
                onChange={(e) => setExpForm({ ...expForm, title: e.target.value })}
                placeholder="e.g., DESCO Electricity Bill"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-slate-700">
                Category
                <select
                  value={expForm.category}
                  onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="utilities">Utilities</option>
                  <option value="maintenance">Maintenance</option>
                  <option value="stationery">Stationery</option>
                  <option value="salary">Staff Allowance</option>
                  <option value="events">School Events</option>
                </select>
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Amount (৳) *
                <input
                  type="number"
                  required
                  min={1}
                  value={expForm.amount}
                  onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono"
                />
              </label>
            </div>
            <label className="block text-xs font-medium text-slate-700">
              Expense Date
              <input
                type="date"
                required
                value={expForm.expenseDate}
                onChange={(e) => setExpForm({ ...expForm, expenseDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowExpenseModal(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Save Expense
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
