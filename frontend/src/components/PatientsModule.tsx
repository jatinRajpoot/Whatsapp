"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Plus,
  Search,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { apiRequest, formatCurrency } from "@/lib/api";
import {
  Appointment,
  FollowUpMessageLog,
  PaginationMeta,
  Patient,
  PatientFeedbackItem,
  Payment,
  PaymentSlip,
  TherapyService,
} from "@/types";

interface PatientsModuleProps {
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
}

interface PatientDetailPayload {
  patient: Patient;
  appointments: Appointment[];
  payments: Payment[];
  payment_slips: PaymentSlip[];
  feedbacks: PatientFeedbackItem[];
  message_logs: FollowUpMessageLog[];
}

export function PatientsModule({ onNotify }: PatientsModuleProps) {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [services, setServices] = useState<TherapyService[]>([]);
  const [autoCreateEnabled, setAutoCreateEnabled] = useState(true);
  const [pagination, setPagination] = useState<PaginationMeta>({ page: 1, per_page: 20, total: 0, pages: 1 });
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState("All");
  const [loading, setLoading] = useState(true);

  const [showAddModal, setShowAddModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    name: "",
    guardian_name: "",
    phone: "",
    email: "",
    age: "",
    gender: "Male",
    date_of_birth: "",
    primary_service: "",
    address: "",
    medical_notes: "",
    send_welcome: true,
  });

  const [detail, setDetail] = useState<PatientDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadPatients = useCallback(
    async (page = 1) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ page: String(page), per_page: "20" });
        if (search.trim()) params.set("q", search.trim());
        if (sourceFilter !== "All") params.set("creation_source", sourceFilter);
        const res = await apiRequest<{
          patients: Patient[];
          pagination: PaginationMeta;
          auto_create_enabled: boolean;
        }>(`/api/patients?${params.toString()}`);
        setPatients(res.patients);
        setPagination(res.pagination);
        setAutoCreateEnabled(res.auto_create_enabled);
      } catch (err: any) {
        onNotify("error", err.message);
      } finally {
        setLoading(false);
      }
    },
    [search, sourceFilter, onNotify]
  );

  useEffect(() => {
    loadPatients(1);
  }, [loadPatients]);

  useEffect(() => {
    apiRequest<{ services: TherapyService[] }>("/api/clinic/services?active_only=true")
      .then((res) => setServices(res.services))
      .catch(() => {});
  }, []);

  const handleCreateManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.phone.trim()) {
      onNotify("error", "Patient name and phone number are required.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ patient: Patient; message: string }>("/api/patients", {
        method: "POST",
        body: JSON.stringify(form),
      });
      onNotify("success", res.message);
      setShowAddModal(false);
      setForm({
        name: "",
        guardian_name: "",
        phone: "",
        email: "",
        age: "",
        gender: "Male",
        date_of_birth: "",
        primary_service: "",
        address: "",
        medical_notes: "",
        send_welcome: true,
      });
      loadPatients(1);
    } catch (err: any) {
      onNotify("error", err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const openPatientDetail = async (id: number) => {
    setDetailLoading(true);
    try {
      const res = await apiRequest<PatientDetailPayload>(`/api/patients/${id}`);
      setDetail(res);
    } catch (err: any) {
      onNotify("error", err.message);
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 overflow-hidden">
      <header className="h-[60px] px-4 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between shrink-0 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
              Patient Management
            </h1>
            <p className="text-xs text-slate-500 hidden sm:block">
              Automatic & manual patient accounts with linked therapists, appointments, and payments
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="px-3.5 py-2 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Manual Registration</span>
        </button>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-20 md:pb-6">
        <div className="max-w-7xl mx-auto space-y-4">
          {/* Auto vs Manual Status Banner */}
          <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-slate-700">
              <UserCheck className="w-4 h-4 text-indigo-600" />
              <span>
                Automatic Account Creation on Enquiry Conversion:{" "}
                <strong className={autoCreateEnabled ? "text-emerald-700" : "text-amber-700"}>
                  {autoCreateEnabled ? "Enabled" : "Disabled"}
                </strong>
                {" "} (toggle anytime in Settings → Clinic & Patients).
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {["All", "automatic", "manual", "enquiry"].map((src) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setSourceFilter(src)}
                  className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold capitalize ${
                    sourceFilter === src
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-slate-50 text-slate-600 border-slate-200"
                  }`}
                >
                  {src}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by Patient ID, child name, guardian, phone, or service..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3">Patient ID</th>
                    <th className="px-4 py-3">Patient Name</th>
                    <th className="px-4 py-3">Guardian</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3">Primary Service</th>
                    <th className="px-4 py-3">Source</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Records</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                        Loading patients...
                      </td>
                    </tr>
                  ) : patients.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                        No patients found.
                      </td>
                    </tr>
                  ) : (
                    patients.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono font-semibold text-indigo-700 whitespace-nowrap">
                          {p.patient_code}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{p.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {p.age ? `${p.age} yrs` : "-"} {p.gender ? `• ${p.gender}` : ""}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{p.guardian_name || "-"}</td>
                        <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">{p.phone}</td>
                        <td className="px-4 py-3 text-slate-700">{p.primary_service || "-"}</td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold capitalize">
                            {p.creation_source}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              p.status === "Active"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {p.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openPatientDetail(p.id)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700 text-[11px] font-medium inline-flex items-center gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View Record</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {pagination.pages > 1 && (
              <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                <span>
                  Page {pagination.page} of {pagination.pages} ({pagination.total} patients)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={pagination.page <= 1}
                    onClick={() => loadPatients(pagination.page - 1)}
                    className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={pagination.page >= pagination.pages}
                    onClick={() => loadPatients(pagination.page + 1)}
                    className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Manual Registration Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateManual}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white">
              <h2 className="text-base font-semibold text-slate-900">Manual Patient Registration</h2>
              <button type="button" onClick={() => setShowAddModal(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Child / Patient Name *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Parent / Guardian Name</label>
                <input
                  value={form.guardian_name}
                  onChange={(e) => setForm({ ...form, guardian_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Phone Number (Unique) *</label>
                <input
                  required
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="+9198XXXXXXXX"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Age</label>
                  <input
                    value={form.age}
                    onChange={(e) => setForm({ ...form, age: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Gender</label>
                  <select
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Primary Therapy Service</label>
                <select
                  value={form.primary_service}
                  onChange={(e) => setForm({ ...form, primary_service: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="">Select service...</option>
                  {services.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Address</label>
                <input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Medical / Developmental Notes</label>
                <textarea
                  rows={2}
                  value={form.medical_notes}
                  onChange={(e) => setForm({ ...form, medical_notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.send_welcome}
                    onChange={(e) => setForm({ ...form, send_welcome: e.target.checked })}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Send account-created welcome WhatsApp template message</span>
                </label>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 flex justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-60"
              >
                {submitting ? "Creating..." : "Create Patient Account"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Full Patient Record Drawer / Modal (Shows Assigned Teacher Names!) */}
      {(detail || detailLoading) && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-3xl max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {detail ? `${detail.patient.name} (${detail.patient.patient_code})` : "Loading record..."}
                </h2>
                {detail && (
                  <p className="text-xs text-slate-500">
                    Guardian: {detail.patient.guardian_name || "-"} • {detail.patient.phone} • Source: {detail.patient.creation_source}
                  </p>
                )}
              </div>
              <button type="button" onClick={() => setDetail(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            {detailLoading && !detail ? (
              <div className="p-10 text-center text-sm text-slate-500">Loading patient history...</div>
            ) : detail ? (
              <div className="p-5 space-y-5 text-xs">
                {/* Appointments with Assigned Teacher Names */}
                <div>
                  <h3 className="font-semibold text-slate-900 mb-2">
                    Appointments & Assigned Therapists ({detail.appointments.length})
                  </h3>
                  {detail.appointments.length === 0 ? (
                    <div className="p-3 rounded-lg bg-slate-50 text-slate-500">No appointments booked yet.</div>
                  ) : (
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500">
                          <tr>
                            <th className="px-3 py-2">Date & Time</th>
                            <th className="px-3 py-2">Service</th>
                            <th className="px-3 py-2">Assigned Teacher(s)</th>
                            <th className="px-3 py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {detail.appointments.map((a) => (
                            <tr key={a.id}>
                              <td className="px-3 py-2 font-mono">{a.appointment_date} {a.start_time}-{a.end_time}</td>
                              <td className="px-3 py-2">{a.service_name}</td>
                              <td className="px-3 py-2 font-medium text-indigo-700">
                                {a.teacher_names || "Unassigned"}
                              </td>
                              <td className="px-3 py-2">{a.status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Payment History */}
                <div>
                  <h3 className="font-semibold text-slate-900 mb-2">
                    Payment History & Receipts ({detail.payments.length})
                  </h3>
                  {detail.payments.length === 0 ? (
                    <div className="p-3 rounded-lg bg-slate-50 text-slate-500">No payments recorded.</div>
                  ) : (
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500">
                          <tr>
                            <th className="px-3 py-2">Date</th>
                            <th className="px-3 py-2">Service</th>
                            <th className="px-3 py-2">Amount</th>
                            <th className="px-3 py-2">Mode</th>
                            <th className="px-3 py-2">Receipt #</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {detail.payments.map((pay) => (
                            <tr key={pay.id}>
                              <td className="px-3 py-2 font-mono">{pay.payment_date}</td>
                              <td className="px-3 py-2">{pay.service_details}</td>
                              <td className="px-3 py-2 font-semibold">{formatCurrency(pay.amount)}</td>
                              <td className="px-3 py-2">{pay.payment_mode}</td>
                              <td className="px-3 py-2 font-mono text-emerald-700">
                                {pay.receipt_number || pay.status}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* WhatsApp Logs */}
                <div>
                  <h3 className="font-semibold text-slate-900 mb-2">
                    Recent Communication Logs ({detail.message_logs.length})
                  </h3>
                  <div className="space-y-1.5">
                    {detail.message_logs.slice(0, 5).map((l) => (
                      <div key={l.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-medium text-slate-800 capitalize">{l.message_type.replaceAll("_", " ")}</div>
                          <div className="text-[11px] text-slate-500 truncate">{l.content}</div>
                        </div>
                        <span className="shrink-0 px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-semibold">
                          {l.status}
                        </span>
                      </div>
                    ))}
                    {detail.message_logs.length === 0 && (
                      <div className="text-slate-500">No messages sent yet.</div>
                    )}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
