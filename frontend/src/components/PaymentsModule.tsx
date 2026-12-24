"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CreditCard,
  Download,
  FileSpreadsheet,
  Plus,
  Printer,
  Search,
  X,
} from "lucide-react";
import { apiRequest, fetchAuthenticatedBlob, formatCurrency, getTodayISO } from "@/lib/api";
import { Appointment, ClinicSettings, Patient, Payment, PaymentSlip } from "@/types";

interface PaymentsModuleProps {
  mode: "payments" | "slips";
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
}

export function PaymentsModule({ mode, onNotify }: PaymentsModuleProps) {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [slips, setSlips] = useState<PaymentSlip[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [clinic, setClinic] = useState<ClinicSettings | null>(null);
  const [currency, setCurrency] = useState("INR");
  const [summary, setSummary] = useState({ total_collected: 0, total_pending: 0, count: 0 });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [loading, setLoading] = useState(true);

  const [showPayModal, setShowPayModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [payForm, setPayForm] = useState({
    patient_id: "",
    appointment_id: "",
    service_details: "Speech Therapy Session",
    amount: "1200",
    payment_date: getTodayISO(),
    payment_mode: "UPI",
    transaction_id: "",
    status: "Paid",
    notes: "",
    auto_generate_slip: true,
  });

  const [previewSlip, setPreviewSlip] = useState<PaymentSlip | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const pParams = new URLSearchParams({ per_page: "50" });
      if (search.trim()) pParams.set("q", search.trim());
      if (statusFilter !== "All") pParams.set("status", statusFilter);

      const sParams = new URLSearchParams({ per_page: "50" });
      if (search.trim()) sParams.set("q", search.trim());

      const [payRes, slipRes] = await Promise.all([
        apiRequest<{ payments: Payment[]; summary: typeof summary; currency: string }>(
          `/api/payments?${pParams.toString()}`
        ),
        apiRequest<{ slips: PaymentSlip[]; clinic: ClinicSettings }>(
          `/api/payment-slips?${sParams.toString()}`
        ),
      ]);
      setPayments(payRes.payments);
      setSummary(payRes.summary);
      setCurrency(payRes.currency || "INR");
      setSlips(slipRes.slips);
      setClinic(slipRes.clinic);
    } catch (err: any) {
      onNotify("error", err.message);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    Promise.all([
      apiRequest<{ patients: Patient[] }>("/api/patients?per_page=100"),
      apiRequest<{ appointments: Appointment[] }>("/api/appointments?per_page=100"),
    ])
      .then(([pRes, aRes]) => {
        setPatients(pRes.patients);
        setAppointments(aRes.appointments);
      })
      .catch(() => {});
  }, []);

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payForm.patient_id || !payForm.amount || !payForm.service_details.trim()) {
      onNotify("error", "Patient, amount, and service details are required.");
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest<{ message: string; slip: PaymentSlip | null }>("/api/payments", {
        method: "POST",
        body: JSON.stringify({
          ...payForm,
          patient_id: Number(payForm.patient_id),
          appointment_id: payForm.appointment_id ? Number(payForm.appointment_id) : null,
          amount: Number(payForm.amount),
          idempotency_key: `${payForm.patient_id}_${Date.now()}`,
        }),
      });
      onNotify("success", res.message);
      setShowPayModal(false);
      setPayForm((prev) => ({ ...prev, transaction_id: "", notes: "" }));
      loadData();
      if (res.slip) setPreviewSlip(res.slip);
    } catch (err: any) {
      onNotify("error", err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateManualSlip = async (paymentId: number) => {
    try {
      const res = await apiRequest<{ slip: PaymentSlip; message: string }>("/api/payment-slips/generate", {
        method: "POST",
        body: JSON.stringify({ payment_id: paymentId }),
      });
      onNotify("success", res.message);
      loadData();
      setPreviewSlip(res.slip);
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handleMarkPaid = async (pay: Payment) => {
    try {
      const res = await apiRequest<{ slip: PaymentSlip | null }>(`/api/payments/${pay.id}`, {
        method: "PUT",
        body: JSON.stringify({ status: "Paid" }),
      });
      onNotify("success", res.slip ? `Marked Paid & generated ${res.slip.receipt_number}` : "Payment updated.");
      loadData();
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handleDownloadPdf = async (slip: PaymentSlip) => {
    try {
      const blob = await fetchAuthenticatedBlob(`/api/payment-slips/${slip.id}/pdf?download=1`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${slip.receipt_number}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      onNotify("success", `Downloaded ${slip.receipt_number}.pdf`);
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handlePrintPdf = async (slip: PaymentSlip) => {
    try {
      const blob = await fetchAuthenticatedBlob(`/api/payment-slips/${slip.id}/pdf?download=0`);
      const url = URL.createObjectURL(blob);
      const win = window.open(url, "_blank");
      if (win) {
        win.addEventListener("load", () => {
          try {
            win.print();
          } catch {
            // ignore cross-viewer print restriction
          }
        });
      }
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const patientAppts = payForm.patient_id
    ? appointments.filter((a) => String(a.patient_id) === payForm.patient_id)
    : [];

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 overflow-hidden">
      <header className="h-[60px] px-4 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between shrink-0 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            {mode === "payments" ? <CreditCard className="w-5 h-5" /> : <FileSpreadsheet className="w-5 h-5" />}
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
              {mode === "payments" ? "Payment Management" : "Payment Slips & Receipts"}
            </h1>
            <p className="text-xs text-slate-500 hidden sm:block">
              Automatic & manual payment receipts with printable PDF download and duplicate prevention
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowPayModal(true)}
          className="px-3.5 py-2 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Record Payment</span>
        </button>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-20 md:pb-6">
        <div className="max-w-7xl mx-auto space-y-4">
          {/* Summary KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Total Collected</div>
              <div className="text-xl font-bold text-emerald-700 mt-1">
                {formatCurrency(summary.total_collected, currency)}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Pending / Partial</div>
              <div className="text-xl font-bold text-amber-600 mt-1">
                {formatCurrency(summary.total_pending, currency)}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Issued Receipts</div>
              <div className="text-xl font-bold text-indigo-700 mt-1">{slips.length}</div>
            </div>
          </div>

          {/* Search & Filters */}
          <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center gap-3 text-xs">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by patient name, phone number, receipt #, or transaction ID..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 outline-none focus:border-indigo-500"
              />
            </div>
            {mode === "payments" && (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-200 bg-white"
              >
                <option value="All">All Statuses</option>
                <option value="Paid">Paid</option>
                <option value="Pending">Pending</option>
                <option value="Partial">Partial</option>
                <option value="Refunded">Refunded</option>
              </select>
            )}
          </div>

          {/* Payments View */}
          {mode === "payments" ? (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <th className="px-4 py-3">Date / ID</th>
                      <th className="px-4 py-3">Patient</th>
                      <th className="px-4 py-3">Service Details</th>
                      <th className="px-4 py-3">Amount & Mode</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Receipt #</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {loading ? (
                      <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500">Loading payments...</td></tr>
                    ) : payments.length === 0 ? (
                      <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500">No payment records found.</td></tr>
                    ) : (
                      payments.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="font-mono font-semibold text-slate-900">{p.payment_date}</div>
                            <div className="text-[11px] font-mono text-slate-500">{p.payment_code}</div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900">{p.patient_name}</div>
                            <div className="text-[11px] text-slate-500">{p.phone}</div>
                          </td>
                          <td className="px-4 py-3">{p.service_details}</td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="font-semibold text-slate-900">{formatCurrency(p.amount, currency)}</div>
                            <div className="text-[11px] text-slate-500">{p.payment_mode} {p.transaction_id ? `• ${p.transaction_id}` : ""}</div>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                p.status === "Paid"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : p.status === "Pending"
                                  ? "bg-amber-50 text-amber-700"
                                  : "bg-blue-50 text-blue-700"
                              }`}
                            >
                              {p.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono text-indigo-700">
                            {p.receipt_number || "-"}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {p.status !== "Paid" && (
                                <button
                                  type="button"
                                  onClick={() => handleMarkPaid(p)}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                                >
                                  Mark Paid
                                </button>
                              )}
                              {p.has_slip && p.slip_id ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const s = slips.find((sl) => sl.id === p.slip_id);
                                    if (s) setPreviewSlip(s);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-indigo-50 text-indigo-700 text-[11px] font-semibold"
                                >
                                  View Slip
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleGenerateManualSlip(p.id)}
                                  className="px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-semibold"
                                >
                                  Generate Slip
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* Payment Slips View */
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <th className="px-4 py-3">Receipt #</th>
                      <th className="px-4 py-3">Patient / Guardian</th>
                      <th className="px-4 py-3">Service</th>
                      <th className="px-4 py-3">Amount & Mode</th>
                      <th className="px-4 py-3">Issued</th>
                      <th className="px-4 py-3 text-right">PDF Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {loading ? (
                      <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">Loading receipts...</td></tr>
                    ) : slips.length === 0 ? (
                      <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">No payment slips generated yet.</td></tr>
                    ) : (
                      slips.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-mono font-semibold text-indigo-700 whitespace-nowrap">
                            {s.receipt_number}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900">{s.patient_name} ({s.patient_code})</div>
                            <div className="text-[11px] text-slate-500">{s.guardian_name || "-"} • {s.phone}</div>
                          </td>
                          <td className="px-4 py-3">{s.service_details}</td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="font-semibold text-slate-900">{formatCurrency(s.amount, currency)}</div>
                            <div className="text-[11px] text-slate-500">{s.payment_mode} • {s.payment_status}</div>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div>{s.payment_date}</div>
                            <div className="text-[11px] text-slate-500 capitalize">{s.generation_mode}</div>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setPreviewSlip(s)}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 text-[11px] font-medium"
                              >
                                Preview
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadPdf(s)}
                                className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>PDF</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handlePrintPdf(s)}
                                className="px-2.5 py-1.5 rounded-lg border border-indigo-200 text-indigo-700 hover:bg-indigo-50 text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>Print</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Record Payment Modal */}
      {showPayModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleRecordPayment}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-xl max-h-[90vh] overflow-y-auto"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white">
              <h2 className="text-base font-semibold text-slate-900">Record Payment</h2>
              <button type="button" onClick={() => setShowPayModal(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Patient *</label>
                <select
                  required
                  value={payForm.patient_id}
                  onChange={(e) => setPayForm({ ...payForm, patient_id: e.target.value, appointment_id: "" })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="">Select patient...</option>
                  {patients.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.name} ({p.patient_code}) — {p.phone}
                    </option>
                  ))}
                </select>
              </div>
              {patientAppts.length > 0 && (
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">Link Appointment (Optional)</label>
                  <select
                    value={payForm.appointment_id}
                    onChange={(e) => {
                      const ap = patientAppts.find((a) => String(a.id) === e.target.value);
                      setPayForm({
                        ...payForm,
                        appointment_id: e.target.value,
                        service_details: ap ? `${ap.service_name} (${ap.appointment_date})` : payForm.service_details,
                        amount: ap && ap.fee_amount ? String(ap.fee_amount) : payForm.amount,
                      });
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="">None</option>
                    {patientAppts.map((a) => (
                      <option key={a.id} value={String(a.id)}>
                        {a.appointment_code} — {a.service_name} ({a.appointment_date})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Service / Therapy Details *</label>
                <input
                  required
                  value={payForm.service_details}
                  onChange={(e) => setPayForm({ ...payForm, service_details: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Amount ({currency}) *</label>
                <input
                  required
                  type="number"
                  min={1}
                  step="0.01"
                  value={payForm.amount}
                  onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Payment Date *</label>
                <input
                  required
                  type="date"
                  value={payForm.payment_date}
                  onChange={(e) => setPayForm({ ...payForm, payment_date: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Payment Mode</label>
                <select
                  value={payForm.payment_mode}
                  onChange={(e) => setPayForm({ ...payForm, payment_mode: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="UPI">UPI</option>
                  <option value="Cash">Cash</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Card">Card</option>
                  <option value="Insurance">Insurance</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Payment Status</label>
                <select
                  value={payForm.status}
                  onChange={(e) => setPayForm({ ...payForm, status: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="Paid">Paid</option>
                  <option value="Pending">Pending</option>
                  <option value="Partial">Partial</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Transaction / Reference ID</label>
                <input
                  value={payForm.transaction_id}
                  onChange={(e) => setPayForm({ ...payForm, transaction_id: e.target.value })}
                  placeholder="Optional (used to prevent duplicates)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={payForm.auto_generate_slip}
                    onChange={(e) => setPayForm({ ...payForm, auto_generate_slip: e.target.checked })}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Automatically generate printable PDF receipt when status is Paid</span>
                </label>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 flex justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowPayModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-60"
              >
                {saving ? "Saving..." : "Save Payment"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Receipt Preview Modal */}
      {previewSlip && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl max-h-[92vh] overflow-y-auto">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white">
              <span className="text-sm font-semibold text-slate-900">
                Receipt Preview — {previewSlip.receipt_number}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadPdf(previewSlip)}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintPdf(previewSlip)}
                  className="px-3 py-1.5 rounded-lg border border-indigo-200 text-indigo-700 hover:bg-indigo-50 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
                <button type="button" onClick={() => setPreviewSlip(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-5 text-xs">
              <div className="border-t-4 border-indigo-600 pt-4 flex flex-wrap justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <h3 className="text-lg font-bold text-blue-900">{clinic?.clinic_name || "CareBridge Clinic"}</h3>
                  <p className="text-slate-500 mt-0.5">{clinic?.clinic_address}</p>
                  <p className="text-slate-500">{clinic?.clinic_phone} • {clinic?.clinic_email}</p>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold text-indigo-600 tracking-wide">PAYMENT RECEIPT</div>
                  <div className="font-mono font-semibold text-slate-900 mt-1">{previewSlip.receipt_number}</div>
                  <div className="text-slate-500">Date: {previewSlip.payment_date}</div>
                  <div className="text-emerald-700 font-semibold uppercase mt-0.5">{previewSlip.payment_status}</div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Patient Details</div>
                  <div className="font-semibold text-slate-900">{previewSlip.patient_name}</div>
                  <div>Patient ID: <span className="font-mono">{previewSlip.patient_code}</span></div>
                  <div>Guardian: {previewSlip.guardian_name || "-"}</div>
                  <div>Phone: <span className="font-mono">{previewSlip.phone}</span></div>
                </div>
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Payment Details</div>
                  <div>Mode: <strong>{previewSlip.payment_mode}</strong></div>
                  <div>Transaction ID: <span className="font-mono">{previewSlip.transaction_id || "N/A"}</span></div>
                  <div>Issued By: {previewSlip.issued_by}</div>
                  <div className="capitalize">Generation: {previewSlip.generation_mode}</div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-blue-900 text-white text-[11px]">
                    <tr>
                      <th className="px-4 py-2.5">Service / Therapy Details</th>
                      <th className="px-4 py-2.5 text-center">Status</th>
                      <th className="px-4 py-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-slate-200">
                      <td className="px-4 py-3 text-slate-900">{previewSlip.service_details}</td>
                      <td className="px-4 py-3 text-center">{previewSlip.payment_status}</td>
                      <td className="px-4 py-3 text-right font-semibold">{formatCurrency(previewSlip.amount, currency)}</td>
                    </tr>
                  </tbody>
                </table>
                <div className="px-4 py-3 bg-emerald-50 flex justify-between items-center font-bold text-emerald-900 text-sm">
                  <span>Total Amount</span>
                  <span>{formatCurrency(previewSlip.amount, currency)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
