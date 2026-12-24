"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Copy,
  ExternalLink,
  MessageSquareHeart,
  Plus,
  Search,
  Star,
  X,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import {
  Appointment,
  FeedbackRequestItem,
  Patient,
  PatientFeedbackItem,
} from "@/types";

interface FeedbackModuleProps {
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
}

function StarRow({ value }: { value: number }) {
  return (
    <div className="inline-flex items-center gap-0.5 text-amber-500">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`w-3.5 h-3.5 ${n <= value ? "fill-amber-400 text-amber-500" : "text-slate-200"}`} />
      ))}
    </div>
  );
}

export function FeedbackModule({ onNotify }: FeedbackModuleProps) {
  const [feedbacks, setFeedbacks] = useState<PatientFeedbackItem[]>([]);
  const [requests, setRequests] = useState<FeedbackRequestItem[]>([]);
  const [summary, setSummary] = useState({
    total_responses: 0,
    average_overall: 0,
    average_staff: 0,
    average_therapy: 0,
    average_combined: 0,
    five_star_count: 0,
    pending_requests: 0,
  });
  const [patients, setPatients] = useState<Patient[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"responses" | "links">("responses");
  const [loading, setLoading] = useState(true);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [form, setForm] = useState({
    patient_id: "",
    appointment_id: "",
    send_whatsapp: true,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = search.trim() ? `?q=${encodeURIComponent(search.trim())}` : "";
      const res = await apiRequest<{
        feedbacks: PatientFeedbackItem[];
        requests: FeedbackRequestItem[];
        summary: typeof summary;
      }>(`/api/feedback${qs}`);
      setFeedbacks(res.feedbacks);
      setRequests(res.requests);
      setSummary(res.summary);
    } catch (err: any) {
      onNotify("error", err.message);
    } finally {
      setLoading(false);
    }
  }, [search, onNotify]);

  useEffect(() => {
    loadData();
    Promise.all([
      apiRequest<{ patients: Patient[] }>("/api/patients?per_page=100"),
      apiRequest<{ appointments: Appointment[] }>("/api/appointments?per_page=100"),
    ])
      .then(([pRes, aRes]) => {
        setPatients(pRes.patients);
        setAppointments(aRes.appointments);
      })
      .catch(() => {});
  }, [loadData]);

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.patient_id) {
      onNotify("error", "Select a patient.");
      return;
    }
    try {
      const res = await apiRequest<{ request: FeedbackRequestItem; already_exists?: boolean }>(
        "/api/feedback/requests",
        {
          method: "POST",
          body: JSON.stringify({
            patient_id: Number(form.patient_id),
            appointment_id: form.appointment_id ? Number(form.appointment_id) : null,
            send_whatsapp: form.send_whatsapp,
          }),
        }
      );
      onNotify(
        res.already_exists ? "info" : "success",
        res.already_exists ? "A feedback link already exists for this session." : "Unique feedback link created and queued!"
      );
      setShowCreateModal(false);
      setTab("links");
      loadData();
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const copyLink = (url: string) => {
    navigator.clipboard?.writeText(url);
    onNotify("info", "Feedback form URL copied to clipboard.");
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 overflow-hidden">
      <header className="h-[60px] px-4 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between shrink-0 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <MessageSquareHeart className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
              Feedback Management
            </h1>
            <p className="text-xs text-slate-500 hidden sm:block">
              Unique post-session feedback links, ratings analytics, and duplicate-submission protection
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="px-3.5 py-2 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Send Feedback Link</span>
        </button>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-20 md:pb-6">
        <div className="max-w-6xl mx-auto space-y-5">
          {/* Ratings KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Overall Rating</div>
              <div className="text-2xl font-bold text-slate-900 mt-1">{summary.average_overall} / 5</div>
              <div className="text-[11px] text-slate-500">{summary.total_responses} total responses</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Staff Behaviour</div>
              <div className="text-2xl font-bold text-indigo-700 mt-1">{summary.average_staff} / 5</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Therapy Satisfaction</div>
              <div className="text-2xl font-bold text-blue-700 mt-1">{summary.average_therapy} / 5</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Pending Links</div>
              <div className="text-2xl font-bold text-amber-600 mt-1">{summary.pending_requests}</div>
              <div className="text-[11px] text-emerald-700">{summary.five_star_count} five-star reviews</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg bg-white p-1 border border-slate-200 text-xs">
              <button
                type="button"
                onClick={() => setTab("responses")}
                className={`px-3.5 py-1.5 rounded-md font-semibold ${tab === "responses" ? "bg-indigo-600 text-white" : "text-slate-600"}`}
              >
                Submitted Feedback ({feedbacks.length})
              </button>
              <button
                type="button"
                onClick={() => setTab("links")}
                className={`px-3.5 py-1.5 rounded-md font-semibold ${tab === "links" ? "bg-indigo-600 text-white" : "text-slate-600"}`}
              >
                Generated Links ({requests.length})
              </button>
            </div>
            {tab === "responses" && (
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search feedback..."
                  className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                />
              </div>
            )}
          </div>

          {tab === "responses" ? (
            <div className="space-y-3">
              {loading ? (
                <div className="p-8 text-center text-sm text-slate-500">Loading feedback...</div>
              ) : feedbacks.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                  No submitted feedback yet.
                </div>
              ) : (
                feedbacks.map((f) => (
                  <div key={f.id} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-sm text-slate-900">{f.patient_name}</span>{" "}
                        <span className="text-slate-500">(Guardian: {f.guardian_name || "-"})</span>
                        <div className="text-[11px] text-slate-500">
                          Therapist: <strong className="text-indigo-700">{f.therapist_name || "-"}</strong> • Session: {f.appointment_date}
                        </div>
                      </div>
                      <span className="text-[11px] text-slate-400">
                        {new Date(f.submitted_at).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-5 text-[11px]">
                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-500">Overall:</span>
                        <StarRow value={f.overall_rating} />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-500">Staff:</span>
                        <StarRow value={f.staff_rating} />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-500">Therapy:</span>
                        <StarRow value={f.therapy_rating} />
                      </div>
                    </div>
                    {f.comments && (
                      <p className="text-slate-700 bg-slate-50 p-3 rounded-lg border border-slate-100">
                        {f.comments}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500">
                      <th className="px-4 py-3">Patient</th>
                      <th className="px-4 py-3">Therapist & Date</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Feedback Link</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {requests.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{r.patient_name}</div>
                          <div className="text-[11px] text-slate-500">{r.phone}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-indigo-700 font-medium">{r.therapist_names || "-"}</div>
                          <div className="text-[11px] text-slate-500">{r.appointment_date}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              r.is_submitted ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {r.is_submitted ? "Submitted" : "Pending"}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] text-slate-600 truncate max-w-[200px]">
                              /feedback/{r.token}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyLink(r.feedback_url)}
                              className="p-1.5 rounded border border-slate-200 hover:bg-slate-100"
                              title="Copy link"
                            >
                              <Copy className="w-3.5 h-3.5 text-slate-600" />
                            </button>
                            <a
                              href={`/feedback/${r.token}`}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1.5 rounded border border-slate-200 hover:bg-indigo-50 text-indigo-600"
                              title="Open feedback form"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateRequest}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Generate & Send Feedback Link</h2>
              <button type="button" onClick={() => setShowCreateModal(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Patient *</label>
                <select
                  required
                  value={form.patient_id}
                  onChange={(e) => setForm({ ...form, patient_id: e.target.value, appointment_id: "" })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="">Select patient...</option>
                  {patients.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.name} ({p.patient_code})
                    </option>
                  ))}
                </select>
              </div>
              {form.patient_id && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Session / Appointment (Optional)</label>
                  <select
                    value={form.appointment_id}
                    onChange={(e) => setForm({ ...form, appointment_id: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="">General feedback</option>
                    {appointments
                      .filter((a) => String(a.patient_id) === form.patient_id)
                      .map((a) => (
                        <option key={a.id} value={String(a.id)}>
                          {a.appointment_date} — {a.service_name} ({a.teacher_names})
                        </option>
                      ))}
                  </select>
                </div>
              )}
              <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.send_whatsapp}
                  onChange={(e) => setForm({ ...form, send_whatsapp: e.target.checked })}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Send unique link via approved WhatsApp template</span>
              </label>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 flex justify-end gap-2 bg-slate-50">
              <button type="button" onClick={() => setShowCreateModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">
                Generate Link
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
