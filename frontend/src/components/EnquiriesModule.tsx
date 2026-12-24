"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  MessageSquarePlus,
  Plus,
  Search,
  UserPlus,
  X,
} from "lucide-react";
import { apiRequest, getTodayISO } from "@/lib/api";
import { EnquiryStatus, PaginationMeta, PatientEnquiry, TherapyService } from "@/types";

interface EnquiriesModuleProps {
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
}

const STATUS_OPTIONS: EnquiryStatus[] = [
  "New",
  "Contacted",
  "Interested",
  "Follow-up Required",
  "Converted",
  "Not Interested",
];

const STATUS_COLORS: Record<string, string> = {
  New: "bg-blue-50 text-blue-700 border-blue-200",
  Contacted: "bg-indigo-50 text-indigo-700 border-indigo-200",
  Interested: "bg-purple-50 text-purple-700 border-purple-200",
  "Follow-up Required": "bg-amber-50 text-amber-700 border-amber-200",
  Converted: "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Not Interested": "bg-slate-100 text-slate-600 border-slate-200",
};

export function EnquiriesModule({ onNotify }: EnquiriesModuleProps) {
  const [enquiries, setEnquiries] = useState<PatientEnquiry[]>([]);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const [services, setServices] = useState<TherapyService[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({ page: 1, per_page: 20, total: 0, pages: 1 });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [loading, setLoading] = useState(true);

  const [showAddModal, setShowAddModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    patient_name: "",
    guardian_name: "",
    phone: "",
    email: "",
    age: "",
    gender: "Male",
    enquiry_date: getTodayISO(),
    required_service: "",
    preferred_time_slot: "10:00 AM - 12:00 PM",
    enquiry_source: "Walk-in",
    follow_up_date: "",
    notes: "",
  });

  const [activeEnquiry, setActiveEnquiry] = useState<PatientEnquiry | null>(null);
  const [followUpNote, setFollowUpNote] = useState("");
  const [followUpOutcome, setFollowUpOutcome] = useState("");
  const [followUpNextDate, setFollowUpNextDate] = useState("");
  const [followUpStatus, setFollowUpStatus] = useState<EnquiryStatus>("Contacted");

  const loadEnquiries = useCallback(
    async (page = 1) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          page: String(page),
          per_page: "20",
        });
        if (search.trim()) params.set("q", search.trim());
        if (statusFilter !== "All") params.set("status", statusFilter);
        const res = await apiRequest<{
          enquiries: PatientEnquiry[];
          status_counts: Record<string, number>;
          pagination: PaginationMeta;
        }>(`/api/enquiries?${params.toString()}`);
        setEnquiries(res.enquiries);
        setStatusCounts(res.status_counts || {});
        setPagination(res.pagination);
      } catch (err: any) {
        onNotify("error", err.message);
      } finally {
        setLoading(false);
      }
    },
    [search, statusFilter, onNotify]
  );

  useEffect(() => {
    loadEnquiries(1);
  }, [loadEnquiries]);

  useEffect(() => {
    apiRequest<{ services: TherapyService[] }>("/api/clinic/services?active_only=true")
      .then((res) => setServices(res.services))
      .catch(() => {});
  }, []);

  const handleCreateEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.patient_name.trim() || !form.phone.trim()) {
      onNotify("error", "Patient/child name and phone number are required.");
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest("/api/enquiries", {
        method: "POST",
        body: JSON.stringify(form),
      });
      onNotify("success", "Enquiry saved to database.");
      setShowAddModal(false);
      setForm({
        patient_name: "",
        guardian_name: "",
        phone: "",
        email: "",
        age: "",
        gender: "Male",
        enquiry_date: getTodayISO(),
        required_service: "",
        preferred_time_slot: "10:00 AM - 12:00 PM",
        enquiry_source: "Walk-in",
        follow_up_date: "",
        notes: "",
      });
      loadEnquiries(1);
    } catch (err: any) {
      onNotify("error", err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (enq: PatientEnquiry, nextStatus: EnquiryStatus) => {
    try {
      await apiRequest(`/api/enquiries/${enq.id}`, {
        method: "PUT",
        body: JSON.stringify({ status: nextStatus }),
      });
      onNotify("success", `Updated ${enq.patient_name} to ${nextStatus}`);
      loadEnquiries(pagination.page);
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handleConvert = async (enq: PatientEnquiry) => {
    try {
      const res = await apiRequest<{ message: string }>(`/api/enquiries/${enq.id}/convert`, {
        method: "POST",
        body: JSON.stringify({ force: false }),
      });
      onNotify("success", res.message);
      loadEnquiries(pagination.page);
      if (activeEnquiry?.id === enq.id) {
        const det = await apiRequest<{ enquiry: PatientEnquiry }>(`/api/enquiries/${enq.id}`);
        setActiveEnquiry(det.enquiry);
      }
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const openHistoryModal = async (enq: PatientEnquiry) => {
    try {
      const res = await apiRequest<{ enquiry: PatientEnquiry }>(`/api/enquiries/${enq.id}`);
      setActiveEnquiry(res.enquiry);
      setFollowUpStatus(res.enquiry.status === "New" ? "Contacted" : res.enquiry.status);
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handleAddFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEnquiry || !followUpNote.trim()) return;
    try {
      const res = await apiRequest<{ enquiry: PatientEnquiry }>(
        `/api/enquiries/${activeEnquiry.id}/follow-ups`,
        {
          method: "POST",
          body: JSON.stringify({
            note: followUpNote.trim(),
            outcome: followUpOutcome.trim(),
            next_follow_up_date: followUpNextDate,
            status_after: followUpStatus,
          }),
        }
      );
      setActiveEnquiry(res.enquiry);
      setFollowUpNote("");
      setFollowUpOutcome("");
      setFollowUpNextDate("");
      onNotify("success", "Follow-up logged.");
      loadEnquiries(pagination.page);
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 overflow-hidden">
      <header className="h-[60px] px-4 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between shrink-0 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <ClipboardList className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
              Patient Enquiry Management
            </h1>
            <p className="text-xs text-slate-500 hidden sm:block">
              Track leads, log follow-ups, and convert enquiries directly into patient accounts
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="px-3.5 py-2 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Enquiry</span>
        </button>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-20 md:pb-6">
        <div className="max-w-7xl mx-auto space-y-4">
          {/* Status Filter Pills */}
          <div className="flex flex-wrap gap-2">
            {["All", ...STATUS_OPTIONS].map((st) => {
              const count =
                st === "All"
                  ? Object.values(statusCounts).reduce((a, b) => a + b, 0)
                  : statusCounts[st] || 0;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                    statusFilter === st
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-white text-slate-600 border-slate-200 hover:border-indigo-300"
                  }`}
                >
                  {st} ({count})
                </button>
              );
            })}
          </div>

          {/* Search Bar */}
          <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by child name, guardian, phone, enquiry ID, or service..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs focus:border-indigo-500 outline-none"
              />
            </div>
          </div>

          {/* Enquiries Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3">Enquiry ID / Date</th>
                    <th className="px-4 py-3">Patient / Guardian</th>
                    <th className="px-4 py-3">Contact</th>
                    <th className="px-4 py-3">Required Service & Slot</th>
                    <th className="px-4 py-3">Source</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                        Loading enquiries...
                      </td>
                    </tr>
                  ) : enquiries.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                        No patient enquiries found matching your filter.
                      </td>
                    </tr>
                  ) : (
                    enquiries.map((e) => (
                      <tr key={e.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-mono font-semibold text-indigo-700">{e.enquiry_code}</div>
                          <div className="text-[11px] text-slate-500">{e.enquiry_date}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">
                            {e.patient_name}{" "}
                            {e.age ? <span className="text-slate-500 font-normal">({e.age}y, {e.gender})</span> : null}
                          </div>
                          <div className="text-[11px] text-slate-500">{e.guardian_name || "-"}</div>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">{e.phone}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-800">{e.required_service || "Not specified"}</div>
                          <div className="text-[11px] text-slate-500">{e.preferred_time_slot || "Flexible"}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{e.enquiry_source}</td>
                        <td className="px-4 py-3">
                          <select
                            value={e.status}
                            disabled={e.status === "Converted"}
                            onChange={(ev) => handleStatusChange(e, ev.target.value as EnquiryStatus)}
                            className={`px-2 py-1 rounded-full border text-[11px] font-semibold outline-none ${
                              STATUS_COLORS[e.status] || "bg-slate-100 text-slate-700 border-slate-200"
                            }`}
                          >
                            {STATUS_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                          {e.converted_patient_code && (
                            <div className="text-[10px] text-emerald-700 font-mono mt-1">
                              {e.converted_patient_code}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openHistoryModal(e)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 text-[11px] font-medium flex items-center gap-1"
                            >
                              <MessageSquarePlus className="w-3.5 h-3.5" />
                              <span>Log ({e.follow_up_count})</span>
                            </button>
                            {e.status !== "Converted" && (
                              <button
                                type="button"
                                onClick={() => handleConvert(e)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center gap-1"
                              >
                                <UserPlus className="w-3.5 h-3.5" />
                                <span>Convert</span>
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

            {pagination.pages > 1 && (
              <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                <span>
                  Page {pagination.page} of {pagination.pages} ({pagination.total} records)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={pagination.page <= 1}
                    onClick={() => loadEnquiries(pagination.page - 1)}
                    className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={pagination.page >= pagination.pages}
                    onClick={() => loadEnquiries(pagination.page + 1)}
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

      {/* Add Enquiry Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateEnquiry}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white">
              <h2 className="text-base font-semibold text-slate-900">New Patient Enquiry</h2>
              <button type="button" onClick={() => setShowAddModal(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Patient / Child Name *</label>
                <input
                  required
                  value={form.patient_name}
                  onChange={(e) => setForm({ ...form, patient_name: e.target.value })}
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
                <label className="block font-medium text-slate-700 mb-1">Phone Number *</label>
                <input
                  required
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="+9198XXXXXXXX"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Email (optional)</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Age (Years)</label>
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
                <label className="block font-medium text-slate-700 mb-1">Enquiry Date</label>
                <input
                  type="date"
                  value={form.enquiry_date}
                  onChange={(e) => setForm({ ...form, enquiry_date: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Required Therapy / Service</label>
                <select
                  value={form.required_service}
                  onChange={(e) => setForm({ ...form, required_service: e.target.value })}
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
              <div>
                <label className="block font-medium text-slate-700 mb-1">Preferred Time Slot</label>
                <input
                  value={form.preferred_time_slot}
                  onChange={(e) => setForm({ ...form, preferred_time_slot: e.target.value })}
                  placeholder="e.g. 10:00 AM - 12:00 PM"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Enquiry Source</label>
                <select
                  value={form.enquiry_source}
                  onChange={(e) => setForm({ ...form, enquiry_source: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="Walk-in">Walk-in</option>
                  <option value="WhatsApp">WhatsApp</option>
                  <option value="Phone Call">Phone Call</option>
                  <option value="Website">Website</option>
                  <option value="Instagram">Instagram</option>
                  <option value="Referral">Referral</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Follow-up Date</label>
                <input
                  type="date"
                  value={form.follow_up_date}
                  onChange={(e) => setForm({ ...form, follow_up_date: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Additional Notes</label>
                <textarea
                  rows={3}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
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
                {submitting ? "Saving..." : "Save Enquiry"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Enquiry History & Follow-up Modal */}
      {activeEnquiry && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {activeEnquiry.patient_name} ({activeEnquiry.enquiry_code})
                </h2>
                <p className="text-xs text-slate-500">
                  Guardian: {activeEnquiry.guardian_name || "-"} • {activeEnquiry.phone}
                </p>
              </div>
              <button type="button" onClick={() => setActiveEnquiry(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-5">
              {activeEnquiry.status !== "Converted" && (
                <form onSubmit={handleAddFollowUp} className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
                  <div className="font-semibold text-slate-900">Log New Follow-up</div>
                  <textarea
                    required
                    rows={2}
                    value={followUpNote}
                    onChange={(e) => setFollowUpNote(e.target.value)}
                    placeholder="Summary of call or WhatsApp discussion..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      value={followUpOutcome}
                      onChange={(e) => setFollowUpOutcome(e.target.value)}
                      placeholder="Outcome (e.g. Interested)"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                    <input
                      type="date"
                      value={followUpNextDate}
                      onChange={(e) => setFollowUpNextDate(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                    <select
                      value={followUpStatus}
                      onChange={(e) => setFollowUpStatus(e.target.value as EnquiryStatus)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                    >
                      {STATUS_OPTIONS.filter((s) => s !== "Converted").map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex justify-between items-center pt-1">
                    <button
                      type="button"
                      onClick={() => handleConvert(activeEnquiry)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                    >
                      Convert to Patient Account
                    </button>
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                    >
                      Add Follow-up Note
                    </button>
                  </div>
                </form>
              )}

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-3">
                  Follow-up History
                </h3>
                <div className="space-y-2.5">
                  {(activeEnquiry.follow_ups || []).map((f) => (
                    <div key={f.id} className="p-3 rounded-lg border border-slate-200 bg-white text-xs">
                      <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                        <span className="font-semibold text-slate-700">{f.created_by}</span>
                        <span>{new Date(f.created_at).toLocaleString()}</span>
                      </div>
                      <p className="text-slate-800">{f.note}</p>
                      <div className="mt-1.5 flex flex-wrap gap-2 text-[11px]">
                        {f.outcome && (
                          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700">
                            Outcome: {f.outcome}
                          </span>
                        )}
                        {f.status_after && (
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                            Status: {f.status_after}
                          </span>
                        )}
                        {f.next_follow_up_date && (
                          <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700">
                            Next: {f.next_follow_up_date}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                  {(!activeEnquiry.follow_ups || activeEnquiry.follow_ups.length === 0) && (
                    <div className="text-xs text-slate-500 text-center py-4">
                      No follow-up notes logged yet.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
